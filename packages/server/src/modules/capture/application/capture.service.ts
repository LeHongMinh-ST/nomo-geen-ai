import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CaptureCommit,
  CaptureSession,
  CaptureTurn,
  EntityDraft,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { normalizeText } from '../../../shared/utils/text.util.js';
import { uuidv7 } from '../../../shared/utils/uuid-v7.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import type { IntentExtractionPort } from '../../ai-gateway/domain/ai.ports.js';
import { INTENT_EXTRACTION_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import type { BundleDraft } from '../../farm-records/domain/farm-records.contract.js';
import { ReferenceCatalogService } from '../../knowledge/application/reference-catalog.service.js';
import {
  CAPTURE_REPOSITORY,
  type CaptureRepository,
} from '../domain/capture.repository.js';
import type {
  CaptureDraftInput,
  CaptureIntentCode,
  CaptureSessionContext,
  FieldProvenance,
} from '../domain/capture.types.js';
import { assertTransition } from '../domain/capture-state-machine.js';
import {
  askForMissingSlot,
  assertValidDrafts,
  computeMissingRequired,
  isAllowedIntent,
  recomputeMissingRequired,
} from '../domain/draft-validator.js';

type DbDraft = EntityDraft;

interface BuildContext {
  text: string;
  intent: CaptureIntentCode;
  source: 'user_voice' | 'user_text' | 'user_chip';
  confidence: number;
  sessionContext: CaptureSessionContext;
  householdId: string;
  modality: 'TEXT' | 'VOICE' | 'CHIP';
  units: Array<{
    id: string;
    speciesLabel: string;
    siteId: string;
    site: { id: string; name: string; type: string };
  }>;
}

const SITE_TYPE_LABEL: Record<string, string> = {
  LUONG: 'Luống',
  CHAU: 'Chậu',
  GIAN: 'Giàn',
  NHA_MANG: 'Nhà màng',
  RUONG: 'Ruộng',
};

const CARE_LABEL: Record<string, string> = {
  watering: 'tưới nước',
  weeding: 'làm cỏ',
  pruning: 'tỉa cành/lá',
  manual_pest_removal: 'bắt sâu thủ công',
  observation: 'quan sát',
};

@Injectable()
export class CaptureService {
  constructor(
    @Inject(CAPTURE_REPOSITORY)
    private readonly repo: CaptureRepository,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly config: ConfigService,
    @Inject(INTENT_EXTRACTION_PORT)
    private readonly ai: IntentExtractionPort,
    private readonly catalog: ReferenceCatalogService,
    private readonly households: HouseholdService,
    private readonly records: FarmRecordsService,
  ) {}

  async createSession(
    actor: { householdId: string; accountId: string },
    context: CaptureSessionContext,
  ) {
    const ttlMinutes =
      this.config.get<number>('CAPTURE_SESSION_TTL_MINUTES') ?? 60;
    const session = await this.repo.createSession({
      householdId: actor.householdId,
      accountId: actor.accountId,
      context: compactContext(context) as Record<string, unknown>,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    });
    return this.present(session, [], []);
  }

  async getSession(actor: { householdId: string }, sessionId: string) {
    const session = await this.requireSession(actor, sessionId);
    const current = await this.expireIfNeeded(session);
    const [turns, drafts] = await Promise.all([
      this.repo.listTurns(sessionId),
      this.repo.listDrafts(sessionId),
    ]);
    return this.present(current, turns, drafts);
  }

  async submitTurn(
    actor: { householdId: string },
    sessionId: string,
    input: {
      clientTurnId?: string;
      text?: string;
      transcript?: string;
      modality?: 'TEXT' | 'VOICE' | 'CHIP';
      chip?: { slot: string; value: unknown; label?: string };
    },
  ) {
    let session = await this.requireSession(actor, sessionId);
    if (input.clientTurnId) {
      const existing = await this.repo.findTurnByClientTurnId(
        sessionId,
        input.clientTurnId,
      );
      if (existing) {
        return this.getSession(actor, sessionId);
      }
    }
    if (session.state === 'DONE' || session.state === 'DISCARDED') {
      throw conflict('SESSION_CLOSED', 'Phiên nhập liệu đã kết thúc.');
    }
    if (session.state === 'COMMITTING') {
      throw conflict('SESSION_COMMITTING', 'Phiên đang được lưu.');
    }
    session = await this.expireIfNeeded(session);
    if (session.state === 'DISCARDED') {
      throw conflict('SESSION_EXPIRED', 'Phiên nhập liệu đã hết hạn.');
    }

    const turns = await this.repo.listTurns(sessionId);
    const currentDrafts = await this.repo.listDrafts(sessionId);
    const modality = input.modality ?? (input.transcript ? 'VOICE' : 'TEXT');
    const text = (
      input.text ??
      input.transcript ??
      (input.chip?.label as string | undefined) ??
      ''
    ).trim();
    if (!text && !input.chip) {
      throw badRequest(
        'TURN_CONTENT_REQUIRED',
        'Cần gửi nội dung lời nói, văn bản hoặc lựa chọn chip.',
      );
    }

    await this.repo.addTurn({
      sessionId,
      clientTurnId: input.clientTurnId,
      turnIndex: turns.length,
      role: 'USER',
      modality: input.chip ? 'CHIP' : modality,
      transcript: modality === 'VOICE' ? text || undefined : undefined,
      normalizedText: text || undefined,
      extractedSlots: input.chip ? input.chip : undefined,
    });

    const units = await this.loadUnits(actor.householdId);
    const context = asRecord(session.context) as CaptureSessionContext;
    const source = modality === 'VOICE' ? 'user_voice' : 'user_text';
    let nextDrafts: CaptureDraftInput[] = draftsToInputs(currentDrafts);
    let warnings: string[] = [];
    let changed = false;
    let blockedOnly = false;
    let assistantQuestion = '';
    let options: Array<{ value: string; label: string }> = [];

    if (input.chip) {
      const applied = await this.applyChip(
        nextDrafts,
        input.chip,
        actor.householdId,
      );
      if (applied) {
        changed = true;
        recomputeMissingRequired(nextDrafts);
      }
    } else {
      const extraction = await this.ai.extract(text, {
        householdId: actor.householdId,
        conversationId: sessionId,
      });
      const safe = extraction.items.filter((item) =>
        isAllowedIntent(item.intent),
      );
      const blocked = extraction.items.filter(
        (item) => !isAllowedIntent(item.intent),
      );
      warnings = blocked.map(
        () => 'Yêu cầu dùng thuốc/bón phân/hóa chất chưa được lưu.',
      );

      if (safe.length > 0) {
        nextDrafts = [];
        for (const item of safe) {
          const built = await this.buildDrafts({
            text,
            intent: item.intent as CaptureIntentCode,
            source,
            confidence: item.confidence,
            sessionContext: context,
            householdId: actor.householdId,
            modality,
            units,
          });
          nextDrafts.push(...built);
        }
        for (const draft of nextDrafts) {
          draft.warnings.push(...warnings);
        }
        changed = true;
      } else if (blocked.length > 0 && nextDrafts.length === 0) {
        blockedOnly = true;
      } else if (nextDrafts.length > 0) {
        changed = await this.applyClarificationReply(
          nextDrafts,
          text,
          source,
          units,
        );
      }

      if (!changed && !blockedOnly && nextDrafts.length === 0) {
        assistantQuestion =
          'Mình chưa nghe rõ việc bạn muốn làm. Bạn muốn trồng cây hay ghi chăm sóc?';
        options = [
          { value: 'trồng cây', label: 'Trồng cây' },
          { value: 'ghi chăm sóc', label: 'Ghi chăm sóc' },
        ];
        const nextState = 'CLARIFYING' as const;
        if (session.state !== nextState)
          assertTransition(session.state, nextState);
        session = await this.repo.updateSession(sessionId, {
          state: nextState,
          lastActivityAt: new Date(),
        });
        await this.appendAssistant(
          sessionId,
          turns.length + 1,
          assistantQuestion,
          options,
        );
        return this.getSession(actor, sessionId);
      }
    }

    if (blockedOnly && nextDrafts.length === 0) {
      const refusal =
        'Thao tác dùng thuốc, bón phân hoặc hóa chất chưa được hỗ trợ ở giai đoạn này nên mình không lưu.';
      session = await this.repo.updateSession(sessionId, {
        state: 'DISCARDED',
        discardReason: 'SAFETY_HANDOFF_NOT_AVAILABLE',
        lastActivityAt: new Date(),
      });
      await this.appendAssistant(sessionId, turns.length + 1, refusal, []);
      return this.getSession(actor, sessionId);
    }

    if (changed) {
      recomputeMissingRequired(nextDrafts);
    }
    const missing = computeMissingRequired(nextDrafts);
    if (nextDrafts.length > 0 && missing.length > 0) {
      options = await this.optionsForMissing(actor.householdId, missing);
    }

    if (nextDrafts.length > 0 && missing.length === 0) {
      const prompt = describeDrafts(nextDrafts);
      assistantQuestion = prompt;
      options = [];
      if (session.state !== 'CONFIRMING') {
        assertTransition(session.state, 'CONFIRMING');
      }
      const saved = await this.persistDrafts(
        sessionId,
        nextDrafts,
        'AWAITING_CONFIRM',
      );
      const nextVersion = changed
        ? session.draftVersion + 1
        : session.draftVersion;
      session = await this.repo.updateSession(sessionId, {
        state: 'CONFIRMING',
        draftVersion: nextVersion,
        lastActivityAt: new Date(),
      });
      await this.appendAssistant(sessionId, turns.length + 1, prompt, []);
      return this.present(session, await this.repo.listTurns(sessionId), saved);
    }

    if (nextDrafts.length > 0) {
      const missingPrompt = askForMissingSlot(missing, options);
      assistantQuestion = missingPrompt.question;
      options = missingPrompt.options;
      if (session.state !== 'CLARIFYING' && session.state !== 'COLLECTING') {
        assertTransition(session.state, 'CLARIFYING');
      }
      const saved = await this.persistDrafts(sessionId, nextDrafts, 'DRAFT');
      const nextVersion = changed
        ? session.draftVersion + 1
        : session.draftVersion;
      session = await this.repo.updateSession(sessionId, {
        state: 'CLARIFYING',
        draftVersion: nextVersion,
        lastActivityAt: new Date(),
      });
      await this.appendAssistant(
        sessionId,
        turns.length + 1,
        assistantQuestion,
        options,
      );
      return this.present(session, await this.repo.listTurns(sessionId), saved);
    }

    const currentTurns = await this.repo.listTurns(sessionId);
    return this.present(session, currentTurns, currentDrafts);
  }

  async correctField(
    actor: { householdId: string },
    sessionId: string,
    input: {
      draftId: string;
      path: string;
      value: unknown;
      source?: 'user_text' | 'user_chip' | 'user_voice';
    },
  ) {
    const session = await this.requireSession(actor, sessionId);
    if (!['CLARIFYING', 'CONFIRMING'].includes(session.state)) {
      throw conflict(
        'SESSION_NOT_EDITABLE',
        'Không thể sửa bản nháp ở trạng thái hiện tại.',
      );
    }
    const drafts = await this.repo.listDrafts(sessionId);
    const target = drafts.find((draft) => draft.id === input.draftId);
    if (!target) {
      throw notFound('DRAFT_NOT_FOUND', 'Không tìm thấy bản nháp.');
    }
    const inputs = draftsToInputs(drafts);
    const targetInput = inputs.find((draft) => draft.id === input.draftId);
    if (!targetInput) {
      throw notFound('DRAFT_NOT_FOUND', 'Không tìm thấy bản nháp.');
    }
    const source = input.source ?? 'user_text';
    if (
      input.path === 'speciesId' &&
      targetInput.payload.intent === 'create_crop_planting'
    ) {
      const entries = await this.catalog.resolveAlias(String(input.value));
      const speciesEntry = entries.find((entry) => entry.kind === 'SPECIES');
      if (!speciesEntry) {
        throw badRequest(
          'SPECIES_NOT_FOUND',
          'Không tìm thấy loài trong danh mục.',
        );
      }
      targetInput.payload.speciesId = speciesEntry.code ?? speciesEntry.id;
      targetInput.payload.speciesLabel = speciesEntry.name;
      targetInput.fieldProvenance.push(
        {
          path: 'speciesId',
          value: speciesEntry.code ?? speciesEntry.id,
          source,
          status: 'confirmed',
        },
        {
          path: 'speciesLabel',
          value: speciesEntry.name,
          source,
          status: 'confirmed',
        },
      );
    } else {
      setNestedValue(targetInput.payload, input.path, input.value);
      const existing = targetInput.fieldProvenance.find(
        (entry) => entry.path === input.path,
      );
      const entry: FieldProvenance = {
        path: input.path,
        value: input.value,
        source,
        status: 'confirmed',
      };
      if (existing) Object.assign(existing, entry);
      else targetInput.fieldProvenance.push(entry);
    }
    if (input.path === 'unitId') {
      delete targetInput.payload.siteId;
    }
    if (input.path === 'siteId') {
      delete targetInput.payload.unitId;
    }
    recomputeMissingRequired(targetInput ? [targetInput] : inputs);
    const missing = computeMissingRequired(inputs);
    const state = missing.length === 0 ? 'CONFIRMING' : 'CLARIFYING';
    if (session.state !== state) assertTransition(session.state, state);
    const nextVersion = session.draftVersion + 1;
    const updatedDrafts = await this.persistDrafts(
      sessionId,
      inputs,
      missing.length === 0 ? 'AWAITING_CONFIRM' : 'DRAFT',
    );
    const updated = await this.repo.updateSession(sessionId, {
      state,
      draftVersion: nextVersion,
      lastActivityAt: new Date(),
    });
    const turns = await this.repo.listTurns(sessionId);
    let question = '';
    let options: Array<{ value: string; label: string }> = [];
    if (missing.length > 0) {
      const prompt = askForMissingSlot(
        missing,
        await this.optionsForMissing(actor.householdId, missing),
      );
      question = prompt.question;
      options = prompt.options;
      await this.appendAssistant(sessionId, turns.length, question, options);
    } else {
      question = describeDrafts(inputs);
      await this.appendAssistant(sessionId, turns.length, question, []);
    }
    return this.present(
      updated,
      await this.repo.listTurns(sessionId),
      updatedDrafts,
    );
  }

  async confirm(
    actor: { householdId: string; accountId: string },
    sessionId: string,
    input: { draftVersion: number; idempotencyKey: string },
  ) {
    const existing = await this.repo.findCommitByKey(input.idempotencyKey);
    if (existing) {
      if (
        existing.sessionId !== sessionId ||
        existing.householdId !== actor.householdId
      ) {
        throw conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key đã được dùng cho phiên khác.',
        );
      }
      return this.presentCommit(existing);
    }

    const session = await this.requireSession(actor, sessionId);
    if (session.expiresAt < new Date()) {
      await this.repo.updateSession(sessionId, {
        state: 'DISCARDED',
        discardReason: 'EXPIRED',
      });
      throw conflict('SESSION_EXPIRED', 'Phiên nhập liệu đã hết hạn.');
    }
    if (session.state !== 'CONFIRMING') {
      throw conflict(
        'INVALID_CAPTURE_STATE',
        'Chỉ có thể lưu khi phiên đang chờ xác nhận.',
        { state: session.state },
      );
    }
    if (session.draftVersion !== input.draftVersion) {
      throw conflict(
        'DRAFT_VERSION_CONFLICT',
        'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
        { currentDraftVersion: session.draftVersion },
      );
    }
    const dbDrafts = await this.repo.listDrafts(sessionId);
    const drafts = draftsToInputs(dbDrafts);
    assertValidDrafts(drafts);

    const { household } = await this.households.getHousehold(actor.householdId);
    const commitId = uuidv7();
    try {
      const commit = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.captureSession.updateMany({
          where: {
            id: sessionId,
            state: 'CONFIRMING',
            draftVersion: input.draftVersion,
          },
          data: { state: 'COMMITTING', lastActivityAt: new Date() },
        });
        if (updated.count === 0) {
          throw conflict(
            'DRAFT_VERSION_CONFLICT',
            'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
          );
        }
        const bundle: BundleDraft[] = drafts.map((draft) => ({
          id: draft.id ?? '',
          entityType: draft.entityType,
          operation: draft.operation,
          payload: draft.payload,
          fieldProvenance: draft.fieldProvenance,
        }));
        const createdRefs = await this.records.commitCaptureBundle(tx, {
          sessionId,
          householdId: actor.householdId,
          actorId: actor.accountId,
          source: 'VOICE_CAPTURE',
          location: {
            provinceCode: household.provinceCode,
            communeCode: household.communeCode,
          },
          drafts: bundle,
        });
        const createdCommit = await tx.captureCommit.create({
          data: {
            id: commitId,
            sessionId,
            householdId: actor.householdId,
            draftVersion: input.draftVersion,
            idempotencyKey: input.idempotencyKey,
            status: 'COMMITTED',
            createdRefs: createdRefs as unknown as Prisma.InputJsonValue,
            rulePackVersion: 'mvp1',
            validatorVersion: 'v1',
            schemaVersion: 1,
            committedAt: new Date(),
          },
        });
        await tx.entityDraft.updateMany({
          where: { sessionId },
          data: { status: 'COMMITTED' },
        });
        await tx.captureSession.update({
          where: { id: sessionId },
          data: { state: 'DONE', lastActivityAt: new Date() },
        });
        await this.outbox.add(tx, {
          type: 'capture.committed',
          aggregateId: sessionId,
          householdId: actor.householdId,
          payload: {
            sessionId,
            commitId,
            createdRefs,
            summary: describeDrafts(drafts),
          },
        });
        return createdCommit;
      });
      return this.presentCommit(commit);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const raced = await this.repo.findCommitByKey(input.idempotencyKey);
        if (raced && raced.householdId === actor.householdId) {
          return this.presentCommit(raced);
        }
        throw conflict(
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key đã được dùng.',
        );
      }
      throw error;
    }
  }

  async cancel(actor: { householdId: string }, sessionId: string) {
    const session = await this.requireSession(actor, sessionId);
    if (session.state === 'DONE') {
      throw conflict('SESSION_DONE', 'Phiên đã lưu, không thể hủy.');
    }
    if (session.state === 'DISCARDED') {
      return this.getSession(actor, sessionId);
    }
    await this.repo.updateSession(sessionId, {
      state: 'DISCARDED',
      discardReason: 'USER_CANCELLED',
      lastActivityAt: new Date(),
    });
    const drafts = await this.repo.listDrafts(sessionId);
    for (const draft of drafts) {
      await this.repo.updateDraft(draft.id, { status: 'DISCARDED' });
    }
    return this.getSession(actor, sessionId);
  }

  private async buildDrafts(ctx: BuildContext): Promise<CaptureDraftInput[]> {
    if (ctx.intent === 'create_crop_planting') {
      const candidates = await this.catalog.resolveSpeciesText(ctx.text);
      const species =
        candidates.length === 1 && !candidates[0].isGeneric
          ? candidates[0]
          : null;
      const item = await this.ai.extract(ctx.text, {
        householdId: ctx.householdId,
      });
      const areaRaw = item.items.find((i) => i.intent === ctx.intent)?.slots
        ?.areaM2;
      const areaM2 = typeof areaRaw === 'number' ? areaRaw : undefined;
      const siteTypeRaw = item.items.find((i) => i.intent === ctx.intent)?.slots
        ?.siteType;
      const siteType = typeof siteTypeRaw === 'string' ? siteTypeRaw : 'LUONG';
      const now = new Date().toISOString();
      const siteName = `${SITE_TYPE_LABEL[siteType] ?? 'Luống'} ${species?.name ?? 'mới'}`;
      const provenance: FieldProvenance[] = [
        {
          path: 'siteType',
          value: siteType,
          source: typeof siteTypeRaw === 'string' ? ctx.source : 'default',
          status: 'auto',
        },
        { path: 'name', value: siteName, source: 'default', status: 'auto' },
        {
          path: 'startDate',
          value: now,
          source: 'default',
          status: 'auto',
        },
        {
          path: 'occurredAt',
          value: now,
          source: 'default',
          status: 'auto',
        },
      ];
      if (areaM2 !== undefined) {
        provenance.push({
          path: 'areaM2',
          value: areaM2,
          source: ctx.source,
          status: 'approx',
          confidence: ctx.confidence,
        });
      }
      if (species) {
        provenance.push(
          {
            path: 'speciesId',
            value: species.speciesId,
            source: ctx.source,
            status: 'auto',
            confidence: ctx.confidence,
          },
          {
            path: 'speciesLabel',
            value: species.name,
            source: ctx.source,
            status: 'auto',
            confidence: ctx.confidence,
          },
        );
      }
      const drafts: CaptureDraftInput[] = [
        {
          operation: 'CREATE',
          entityType: 'SITE',
          payload: {
            intent: 'create_crop_planting',
            localRef: 'site',
            siteType,
            name: siteName,
            ...(areaM2 !== undefined ? { areaM2 } : {}),
          },
          fieldProvenance: provenance.filter((entry) =>
            ['siteType', 'name', 'areaM2'].includes(entry.path),
          ),
          missingRequired: [],
          missingRecommended: areaM2 === undefined ? ['area_m2'] : [],
          warnings: [],
          status: 'DRAFT',
        },
        {
          operation: 'CREATE',
          entityType: 'PRODUCTION_UNIT',
          payload: {
            intent: 'create_crop_planting',
            localRef: 'unit',
            siteRef: 'site',
            ...(species
              ? {
                  speciesId: species.speciesId,
                  speciesLabel: species.name,
                  catalogStatus: 'VERIFIED',
                }
              : {}),
            startDate: now,
          },
          fieldProvenance: provenance.filter((entry) =>
            ['speciesId', 'speciesLabel', 'startDate'].includes(entry.path),
          ),
          missingRequired: species ? [] : ['species'],
          missingRecommended: [],
          warnings: [],
          status: 'DRAFT',
        },
        {
          operation: 'CREATE',
          entityType: 'EVENT_LOG',
          payload: {
            intent: 'create_crop_planting',
            eventType: 'planting',
            siteRef: 'site',
            unitRef: 'unit',
            occurredAt: now,
            note: ctx.text,
            body: { note: ctx.text },
          },
          fieldProvenance: [
            {
              path: 'occurredAt',
              value: now,
              source: 'default',
              status: 'auto',
            },
            {
              path: 'note',
              value: ctx.text,
              source: ctx.source,
              status: 'auto',
            },
          ],
          missingRequired: [],
          missingRecommended: [],
          warnings: [],
          status: 'DRAFT',
        },
      ];
      recomputeMissingRequired(drafts);
      return drafts;
    }

    const eventTypeRaw = await this.ai
      .extract(ctx.text, { householdId: ctx.householdId })
      .then(
        (result) =>
          result.items.find((item) => item.intent === 'log_care_event')?.slots
            ?.eventType,
      );
    const eventType =
      typeof eventTypeRaw === 'string' ? eventTypeRaw.toLowerCase() : '';
    let unitId =
      typeof ctx.sessionContext.unitId === 'string'
        ? ctx.sessionContext.unitId
        : undefined;
    let siteId =
      typeof ctx.sessionContext.siteId === 'string'
        ? ctx.sessionContext.siteId
        : undefined;
    let targetSource: FieldProvenance['source'] = 'context';
    if (!unitId && !siteId) {
      const matched = matchUnitFromText(ctx.units, ctx.text);
      if (matched) {
        unitId = matched.id;
        siteId = matched.siteId;
        targetSource = ctx.source;
      }
    }
    const now = new Date().toISOString();
    const provenance: FieldProvenance[] = [
      {
        path: 'eventType',
        value: eventType,
        source: ctx.source,
        status: 'auto',
        confidence: ctx.confidence,
      },
      { path: 'occurredAt', value: now, source: 'default', status: 'auto' },
      { path: 'note', value: ctx.text, source: ctx.source, status: 'auto' },
    ];
    if (unitId) {
      provenance.push({
        path: 'unitId',
        value: unitId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    } else if (siteId) {
      provenance.push({
        path: 'siteId',
        value: siteId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    }
    const drafts: CaptureDraftInput[] = [
      {
        operation: 'CREATE',
        entityType: 'EVENT_LOG',
        payload: {
          intent: 'log_care_event',
          eventType,
          ...(unitId ? { unitId } : {}),
          ...(siteId && !unitId ? { siteId } : {}),
          occurredAt: now,
          note: ctx.text,
          body: { note: ctx.text },
        },
        fieldProvenance: provenance,
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      },
    ];
    recomputeMissingRequired(drafts);
    return drafts;
  }

  private async applyClarificationReply(
    drafts: CaptureDraftInput[],
    text: string,
    source: 'user_voice' | 'user_text' | 'user_chip',
    units: BuildContext['units'],
  ): Promise<boolean> {
    const missing = computeMissingRequired(drafts);
    let changed = false;
    if (missing.includes('species')) {
      const candidates = await this.catalog.resolveSpeciesText(text);
      if (candidates.length === 1 && !candidates[0].isGeneric) {
        const species = candidates[0];
        const unitDraft = drafts.find(
          (draft) => draft.entityType === 'PRODUCTION_UNIT',
        );
        if (unitDraft) {
          unitDraft.payload.speciesId = species.speciesId;
          unitDraft.payload.speciesLabel = species.name;
          unitDraft.payload.catalogStatus = 'VERIFIED';
          unitDraft.fieldProvenance.push(
            {
              path: 'speciesId',
              value: species.speciesId,
              source,
              status: 'confirmed',
            },
            {
              path: 'speciesLabel',
              value: species.name,
              source,
              status: 'confirmed',
            },
          );
          const siteDraft = drafts.find((draft) => draft.entityType === 'SITE');
          if (siteDraft && typeof siteDraft.payload.siteType === 'string') {
            const name = `${SITE_TYPE_LABEL[siteDraft.payload.siteType] ?? 'Luống'} ${species.name}`;
            siteDraft.payload.name = name;
            const existing = siteDraft.fieldProvenance.find(
              (entry) => entry.path === 'name',
            );
            if (existing) existing.value = name;
          }
          changed = true;
        }
      }
    }
    if (missing.includes('target')) {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      const matched = matchUnitFromText(units, text);
      if (eventDraft && matched) {
        eventDraft.payload.unitId = matched.id;
        eventDraft.payload.siteId = matched.siteId;
        eventDraft.fieldProvenance.push(
          {
            path: 'unitId',
            value: matched.id,
            source,
            status: 'confirmed',
          },
          {
            path: 'siteId',
            value: matched.siteId,
            source,
            status: 'confirmed',
          },
        );
        changed = true;
      }
    }
    if (missing.includes('eventType')) {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      const normalized = normalizeText(text);
      const detected = Object.keys(CARE_LABEL).find((key) => {
        const label = CARE_LABEL[key];
        return label ? normalized.includes(normalizeText(label)) : false;
      });
      if (eventDraft && detected) {
        eventDraft.payload.eventType = detected;
        eventDraft.fieldProvenance.push({
          path: 'eventType',
          value: detected,
          source,
          status: 'confirmed',
        });
        changed = true;
      }
    }
    if (changed) {
      recomputeMissingRequired(drafts);
    }
    return changed;
  }

  private async applyChip(
    drafts: CaptureDraftInput[],
    chip: { slot: string; value: unknown; label?: string },
    householdId: string,
  ): Promise<boolean> {
    if (chip.slot === 'species') {
      const entry = await this.catalog.resolveAlias(String(chip.value));
      const speciesEntry = entry.find((e) => e.kind === 'SPECIES');
      if (!speciesEntry) return false;
      return this.applyClarificationReply(
        drafts,
        speciesEntry.name,
        'user_chip',
        await this.loadUnits(householdId),
      );
    }
    if (chip.slot === 'target') {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      if (!eventDraft) return false;
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === chip.value);
      if (!unit) return false;
      eventDraft.payload.unitId = unit.id;
      eventDraft.payload.siteId = unit.siteId;
      eventDraft.fieldProvenance.push(
        {
          path: 'unitId',
          value: unit.id,
          source: 'user_chip',
          status: 'confirmed',
        },
        {
          path: 'siteId',
          value: unit.siteId,
          source: 'user_chip',
          status: 'confirmed',
        },
      );
      recomputeMissingRequired(drafts);
      return true;
    }
    if (chip.slot === 'eventType') {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      if (!eventDraft) return false;
      eventDraft.payload.eventType = String(chip.value);
      eventDraft.fieldProvenance.push({
        path: 'eventType',
        value: chip.value,
        source: 'user_chip',
        status: 'confirmed',
      });
      recomputeMissingRequired(drafts);
      return true;
    }
    return false;
  }

  private async optionsForMissing(
    householdId: string,
    missing: string[],
  ): Promise<Array<{ value: string; label: string }>> {
    if (missing.includes('species')) {
      const species = await this.catalog.listSpecies(false);
      return species.slice(0, 5).map((item) => ({
        value: item.speciesId,
        label: item.name,
      }));
    }
    if (missing.includes('target')) {
      const units = await this.loadUnits(householdId);
      return units.slice(0, 5).map((item) => ({
        value: item.id,
        label: `${item.speciesLabel} - ${item.site.name}`,
      }));
    }
    if (missing.includes('eventType')) {
      return askForMissingSlot(['eventType']).options;
    }
    return [];
  }

  private async loadUnits(householdId: string) {
    const units = await this.records.listUnits(householdId);
    return units.map((unit) => ({
      id: unit.id,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      site: {
        id: unit.site.id,
        name: unit.site.name,
        type: unit.site.type,
      },
    }));
  }

  private async persistDrafts(
    sessionId: string,
    drafts: CaptureDraftInput[],
    status: 'DRAFT' | 'AWAITING_CONFIRM',
  ) {
    for (const draft of drafts) {
      draft.status = status;
      recomputeMissingRequired([draft]);
    }
    return this.repo.replaceDrafts(
      sessionId,
      drafts.map((draft) => ({
        operation: draft.operation,
        entityType: draft.entityType,
        payload: draft.payload,
        fieldProvenance: draft.fieldProvenance,
        missingRequired: draft.missingRequired,
        missingRecommended: draft.missingRecommended,
        warnings: draft.warnings,
        status: draft.status,
      })),
    );
  }

  private async appendAssistant(
    sessionId: string,
    turnIndex: number,
    question: string,
    options: Array<{ value: string; label: string }>,
  ) {
    const turns = await this.repo.listTurns(sessionId);
    await this.repo.addTurn({
      sessionId,
      turnIndex: Math.max(turnIndex, turns.length),
      role: 'ASSISTANT',
      modality: 'SYSTEM',
      assistantQuestion: question,
      extractedSlots: { options },
    });
  }

  private async requireSession(
    actor: { householdId: string },
    sessionId: string,
  ) {
    const session = await this.repo.findSessionById(sessionId);
    if (!session || session.householdId !== actor.householdId) {
      throw notFound(
        'CAPTURE_SESSION_NOT_FOUND',
        'Không tìm thấy phiên nhập liệu.',
      );
    }
    return session;
  }

  private async expireIfNeeded(
    session: CaptureSession,
  ): Promise<CaptureSession> {
    if (
      session.expiresAt < new Date() &&
      !['DONE', 'DISCARDED', 'COMMITTING'].includes(session.state)
    ) {
      return this.repo.updateSession(session.id, {
        state: 'DISCARDED',
        discardReason: 'EXPIRED',
      });
    }
    return session;
  }

  private present(
    session: CaptureSession,
    turns: CaptureTurn[],
    drafts: EntityDraft[],
  ) {
    const latestAssistant = [...turns]
      .reverse()
      .find((turn) => turn.role === 'ASSISTANT');
    const assistantMeta = asRecord(latestAssistant?.extractedSlots);
    return {
      sessionId: session.id,
      state: session.state,
      draftVersion: session.draftVersion,
      schemaVersion: session.schemaVersion,
      context: asRecord(session.context),
      expiresAt: session.expiresAt,
      discardReason: session.discardReason,
      assistantQuestion: latestAssistant?.assistantQuestion ?? null,
      options: Array.isArray(assistantMeta.options)
        ? assistantMeta.options
        : [],
      drafts: drafts.map((draft) => ({
        draftId: draft.id,
        operation: draft.operation,
        entityType: draft.entityType,
        payload: asRecord(draft.payload),
        fieldProvenance: asArray(draft.fieldProvenance),
        missingRequired: asStringArray(draft.missingRequired),
        missingRecommended: asStringArray(draft.missingRecommended),
        warnings: asStringArray(draft.warnings),
        status: draft.status,
      })),
      turns: turns.map((turn) => ({
        turnId: turn.id,
        role: turn.role,
        modality: turn.modality,
        text: turn.normalizedText ?? turn.transcript ?? null,
        assistantQuestion: turn.assistantQuestion ?? null,
        createdAt: turn.createdAt,
      })),
    };
  }

  private presentCommit(commit: CaptureCommit) {
    return {
      commitId: commit.id,
      sessionId: commit.sessionId,
      status: commit.status,
      createdRefs: asArray(commit.createdRefs),
      idempotencyKey: commit.idempotencyKey,
      committedAt: commit.committedAt,
    };
  }
}

function compactContext(
  context: CaptureSessionContext,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (context.farmId) result.farmId = context.farmId;
  if (context.siteId) result.siteId = context.siteId;
  if (context.unitId) result.unitId = context.unitId;
  if (context.screen) result.screen = context.screen;
  return result;
}

function draftsToInputs(drafts: DbDraft[]): CaptureDraftInput[] {
  return drafts.map((draft) => ({
    id: draft.id,
    operation: draft.operation,
    entityType: draft.entityType,
    payload: asRecord(draft.payload),
    fieldProvenance: asArray(draft.fieldProvenance).filter(
      (entry): entry is FieldProvenance =>
        typeof entry === 'object' &&
        entry !== null &&
        'path' in entry &&
        'source' in entry &&
        'status' in entry,
    ),
    missingRequired: asStringArray(draft.missingRequired),
    missingRecommended: asStringArray(draft.missingRecommended),
    warnings: asStringArray(draft.warnings),
    status: draft.status as CaptureDraftInput['status'],
  }));
}

function describeDrafts(drafts: CaptureDraftInput[]): string {
  const lines: string[] = [];
  for (const draft of drafts) {
    const payload = draft.payload;
    if (payload.intent === 'create_crop_planting') {
      if (draft.entityType === 'PRODUCTION_UNIT') {
        lines.push(
          `Trồng ${String(payload.speciesLabel ?? 'cây')} tại khu vực đã chọn${
            typeof payload.areaM2 === 'number' ? ` (${payload.areaM2} m²)` : ''
          }.`,
        );
      }
    } else if (draft.entityType === 'EVENT_LOG') {
      const eventType = String(payload.eventType ?? '');
      lines.push(
        `Ghi ${CARE_LABEL[eventType] ?? eventType} cho cây/khu vực đã chọn.`,
      );
    }
  }
  return lines.length > 0
    ? `Bạn xác nhận lưu: ${lines.join(' ')}`
    : 'Bạn xác nhận lưu bản nháp này?';
}

function matchUnitFromText(
  units: BuildContext['units'],
  text: string,
): BuildContext['units'][number] | null {
  const normalized = normalizeText(text);
  const matches = units.filter((unit) => {
    const label = normalizeText(unit.speciesLabel);
    const siteName = normalizeText(unit.site.name);
    return (
      normalized.includes(label) ||
      normalized.includes(siteName) ||
      label.includes(normalized) ||
      siteName.includes(normalized)
    );
  });
  const only = matches.length === 1 ? matches.at(0) : undefined;
  return only ?? null;
}

function setNestedValue(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const parts = path.split('.').filter(Boolean);
  const leaf = parts.at(-1);
  if (!leaf) return;
  let current = target;
  for (const key of parts.slice(0, -1)) {
    const next = current[key];
    if (typeof next !== 'object' || next === null || Array.isArray(next)) {
      const created: Record<string, unknown> = {};
      current[key] = created;
      current = created;
    } else {
      current = next as Record<string, unknown>;
    }
  }
  current[leaf] = value;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
