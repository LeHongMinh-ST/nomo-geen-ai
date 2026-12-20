import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CaptureCommit,
  CaptureSession,
  CaptureTurn,
  EntityDraft,
  OutputType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  badRequest,
  conflict,
  notFound,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import { OutboxService } from '../../../shared/outbox/outbox.service.js';
import { inferOutputTypeFromText } from '../../../shared/utils/output-type.util.js';
import { normalizeText } from '../../../shared/utils/text.util.js';
import { uuidv7 } from '../../../shared/utils/uuid-v7.js';
import { HouseholdService } from '../../access-household/application/household.service.js';
import {
  HOUSEHOLD_PROFILE_FIELDS,
  normalizeHouseholdGoals,
  normalizeHouseholdProfilePatch,
  normalizeSensitiveGroups,
} from '../../access-household/domain/household.js';
import type {
  ExtractedIntent,
  IntentExtractionPort,
  IntentExtractionResult,
} from '../../ai-gateway/domain/ai.ports.js';
import { INTENT_EXTRACTION_PORT } from '../../ai-gateway/domain/ai.tokens.js';
import { CarePlanningService } from '../../care-planning/application/care-planning.service.js';
import { matchCareUnitByText } from '../../care-planning/domain/care-unit-match.js';
import { FarmRecordsService } from '../../farm-records/application/farm-records.service.js';
import type {
  BundleDraft,
  CreatedRef,
} from '../../farm-records/domain/farm-records.contract.js';
import { FARM_PROFILE_FIELDS } from '../../farm-records/domain/farm-records.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import {
  ReferenceCatalogService,
  type SpeciesCandidate,
} from '../../knowledge/application/reference-catalog.service.js';
import type { PreparedApplication } from '../../safety-decision/application/safety-decision.service.js';
import { SafetyDecisionService } from '../../safety-decision/application/safety-decision.service.js';
import { REASON } from '../../safety-decision/domain/safety-policy.js';
import {
  DAY_MS,
  parseSingleAppliedAt,
  toVnDateString,
} from '../../safety-decision/domain/safety-time.js';
import {
  CAPTURE_REPOSITORY,
  type CaptureRepository,
} from '../domain/capture.repository.js';
import {
  type CaptureDraftInput,
  type CaptureIntentCode,
  type CaptureSessionContext,
  type FieldProvenance,
  speciesCatalogStatus,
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
  item: ExtractedIntent;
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
    domain: string;
    site: { id: string; name: string; type: string };
  }>;
}

const SITE_TYPE_LABEL: Record<string, string> = {
  LUONG: 'Luống',
  CHAU: 'Chậu',
  GIAN: 'Giàn',
  NHA_MANG: 'Nhà màng',
  RUONG: 'Ruộng',
  VUON: 'Vườn',
};

const HOUSEHOLD_GOAL_LABEL: Record<string, string> = {
  family_food: 'tự cung tự cấp',
  market_sale: 'bán ra thị trường',
  safe_produce: 'sản xuất an toàn',
  cost_saving: 'tiết kiệm chi phí',
};

const SENSITIVE_GROUP_LABEL: Record<string, string> = {
  children: 'trẻ nhỏ',
  elderly: 'người cao tuổi',
  pregnant: 'phụ nữ mang thai',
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
    private readonly carePlanning: CarePlanningService,
    private readonly products: ProductCatalogService,
    private readonly safety: SafetyDecisionService,
  ) {}

  async createSession(
    actor: { householdId: string; accountId: string },
    context: CaptureSessionContext,
    options?: { conversationId?: string },
  ) {
    const ttlMinutes =
      this.config.get<number>('CAPTURE_SESSION_TTL_MINUTES') ?? 60;
    const conversationId = options?.conversationId ?? context.conversationId;
    await this.assertConversationOwned(actor.householdId, conversationId);
    const session = await this.repo.createSession({
      householdId: actor.householdId,
      accountId: actor.accountId,
      conversationId,
      context: compactContext(context) as Record<string, unknown>,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    });
    return this.present(session, [], []);
  }

  async createProposalSession(
    actor: { householdId: string; accountId: string },
    input: {
      conversationId: string;
      context: CaptureSessionContext;
      drafts: CaptureDraftInput[];
      question: string;
    },
  ) {
    assertValidDrafts(input.drafts, { allowMissingRequired: true });
    await this.assertConversationOwned(actor.householdId, input.conversationId);
    const ttlMinutes =
      this.config.get<number>('CAPTURE_SESSION_TTL_MINUTES') ?? 60;
    const session = await this.repo.createSession({
      householdId: actor.householdId,
      accountId: actor.accountId,
      conversationId: input.conversationId,
      context: compactContext({
        ...input.context,
        conversationId: input.conversationId,
      }) as Record<string, unknown>,
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
    });
    for (const draft of input.drafts) {
      draft.status = 'AWAITING_CONFIRM';
      recomputeMissingRequired([draft]);
    }
    const missing = computeMissingRequired(input.drafts);
    if (missing.length > 0) {
      const savedDrafts = await this.persistDrafts(
        session.id,
        input.drafts,
        'DRAFT',
      );
      const updated = await this.repo.updateSession(session.id, {
        state: 'CLARIFYING',
        draftVersion: 1,
        lastActivityAt: new Date(),
      });
      const prompt = askForMissingSlot(
        missing,
        await this.optionsForMissing(
          actor.householdId,
          missing,
          carePlanUnitId(input.drafts),
        ),
      );
      await this.appendAssistant(
        session.id,
        0,
        prompt.question,
        prompt.options,
      );
      return this.present(
        updated,
        await this.repo.listTurns(session.id),
        savedDrafts,
      );
    }
    const savedDrafts = await this.persistDrafts(
      session.id,
      input.drafts,
      'AWAITING_CONFIRM',
    );
    const updated = await this.repo.updateSession(session.id, {
      state: 'CONFIRMING',
      draftVersion: 1,
      lastActivityAt: new Date(),
    });
    await this.appendAssistant(session.id, 0, input.question, []);
    return this.present(
      updated,
      await this.repo.listTurns(session.id),
      savedDrafts,
    );
  }

  private async assertConversationOwned(
    householdId: string,
    conversationId: string | undefined,
  ): Promise<void> {
    if (!conversationId) return;
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, householdId },
    });
    if (!conversation) {
      throw notFound(
        'CONVERSATION_NOT_FOUND',
        'Không tìm thấy cuộc trò chuyện.',
      );
    }
  }

  async getConversationIdForSession(
    actor: { householdId: string },
    sessionId: string,
  ): Promise<string | null> {
    const session = await this.repo.findSessionById(sessionId);
    if (!session || session.householdId !== actor.householdId) {
      throw notFound(
        'CAPTURE_SESSION_NOT_FOUND',
        'Không tìm thấy phiên nhập liệu.',
      );
    }
    return session.conversationId;
  }

  async findContinuableSession(
    actor: { householdId: string },
    conversationId: string,
    captureSessionId?: string,
  ): Promise<{ sessionId: string } | null> {
    const session = captureSessionId
      ? await this.repo.findSessionById(captureSessionId)
      : await this.repo.findOpenSessionByConversation(conversationId);
    if (!session) {
      if (captureSessionId) {
        throw notFound(
          'CAPTURE_SESSION_NOT_FOUND',
          'Không tìm thấy phiên nhập liệu.',
        );
      }
      return null;
    }
    if (
      session.householdId !== actor.householdId ||
      (session.conversationId && session.conversationId !== conversationId)
    ) {
      throw notFound(
        'CAPTURE_SESSION_NOT_FOUND',
        'Không tìm thấy phiên nhập liệu.',
      );
    }
    if (!['COLLECTING', 'CLARIFYING', 'CONFIRMING'].includes(session.state)) {
      return null;
    }
    const current = await this.expireIfNeeded(session);
    if (current.state === 'DISCARDED') return null;
    return { sessionId: current.id };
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
    turnOptions?: {
      preExtracted?: IntentExtractionResult;
      skipUserTurn?: boolean;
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
    const previousOptions = this.latestAssistantOptions(turns);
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

    if (!turnOptions?.skipUserTurn) {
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
    }

    const units = await this.loadUnits(actor.householdId);
    const context = await this.sanitizeSessionContext(
      actor.householdId,
      asRecord(session.context) as CaptureSessionContext,
      units,
    );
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
      const extraction =
        turnOptions?.preExtracted ??
        (await this.ai.extract(text, {
          householdId: actor.householdId,
          ...(session.conversationId
            ? { conversationId: session.conversationId }
            : {}),
        }));
      const safe = extraction.items.filter((item) =>
        isAllowedIntent(item.intent),
      );
      const blocked = extraction.items.filter(
        (item) => !isAllowedIntent(item.intent),
      );
      warnings = blocked.map(
        () => 'Yêu cầu này chưa được hỗ trợ nên chưa được lưu.',
      );

      const hasHouseholdDraft = nextDrafts.some(
        (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
      );
      const existingIntents = new Set(
        nextDrafts.map((draft) => String(draft.payload.intent ?? '')),
      );
      const repliesToExisting =
        nextDrafts.length > 0 &&
        safe.some((item) => existingIntents.has(item.intent));
      if (safe.length > 0 && !hasHouseholdDraft && !repliesToExisting) {
        nextDrafts = [];
        for (const item of safe) {
          const built = await this.buildDrafts({
            text,
            item,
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
      } else if (safe.length > 0 && hasHouseholdDraft) {
        changed = await this.applyClarificationReply(
          nextDrafts,
          text,
          source,
          units,
          extraction.items,
          actor.householdId,
          previousOptions,
        );
      } else if (blocked.length > 0 && nextDrafts.length === 0) {
        blockedOnly = true;
      } else if (nextDrafts.length > 0) {
        changed = await this.applyClarificationReply(
          nextDrafts,
          text,
          source,
          units,
          extraction.items,
          actor.householdId,
          previousOptions,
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
      const clarification =
        'Mình chưa hỗ trợ việc ghi này ở phiên bản hiện tại. Bạn có thể ghi nhật ký chăm sóc hoặc ghi nhận bón/phun với sản phẩm đã có trong danh mục.';
      if (session.state !== 'CLARIFYING') {
        assertTransition(session.state, 'CLARIFYING');
      }
      session = await this.repo.updateSession(sessionId, {
        state: 'CLARIFYING',
        lastActivityAt: new Date(),
      });
      await this.appendAssistant(
        sessionId,
        turns.length + 1,
        clarification,
        [],
      );
      return this.getSession(actor, sessionId);
    }

    if (changed) {
      recomputeMissingRequired(nextDrafts);
    }
    const missing = computeMissingRequired(nextDrafts);
    const speciesHints =
      nextDrafts.length > 0 &&
      missing.includes('species') &&
      modality !== 'CHIP' &&
      text.trim()
        ? await this.catalog.suggestSpecies(text, 3)
        : [];
    if (nextDrafts.length > 0 && missing.length > 0) {
      options = await this.optionsForMissing(
        actor.householdId,
        missing,
        carePlanUnitId(nextDrafts),
        speciesHints,
      );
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
      assistantQuestion =
        missing[0] === 'species' && speciesHints[0] && modality !== 'CHIP'
          ? `Bạn vừa nói "${text.trim().replace(/\s+/g, ' ').slice(0, 80)}" — có phải bạn muốn trồng ${speciesHints[0].name} không?`
          : missingPrompt.question;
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
    if (targetInput.entityType === 'HOUSEHOLD_PROFILE') {
      if (
        input.path === 'location' ||
        input.path === 'provinceCode' ||
        input.path === 'communeCode'
      ) {
        if (input.path === 'location' || typeof input.value === 'string') {
          const raw = String(input.value ?? '').trim();
          const looksLikeCodes =
            /^[A-Za-z0-9_-]+$/.test(raw) && raw.length <= 10;
          if (input.path !== 'location' && looksLikeCodes) {
            setProfileDraftField(
              targetInput,
              input.path,
              raw.toUpperCase(),
              source,
              'confirmed',
            );
          } else {
            const resolved = await this.resolveLocationFromText(raw);
            if (!resolved) {
              throw badRequest(
                'LOCATION_NOT_FOUND',
                'Không tìm thấy tỉnh/xã này trong danh mục. Bạn thử nói rõ tỉnh và xã/phường.',
              );
            }
            setProfileDraftField(
              targetInput,
              'provinceCode',
              resolved.provinceCode,
              source,
              'confirmed',
            );
            setProfileDraftField(
              targetInput,
              'communeCode',
              resolved.communeCode,
              source,
              'confirmed',
            );
          }
        } else {
          throw badRequest('INVALID_LOCATION', 'Mã tỉnh/xã không hợp lệ.');
        }
      } else if (input.path === 'goals') {
        const values =
          typeof input.value === 'string'
            ? input.value
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean)
            : input.value;
        setProfileDraftField(
          targetInput,
          'goals',
          normalizeHouseholdGoals(values),
          source,
          'confirmed',
        );
      } else if (input.path === 'sensitiveGroups') {
        const values =
          typeof input.value === 'string'
            ? input.value
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean)
            : input.value;
        setProfileDraftField(
          targetInput,
          'sensitiveGroups',
          normalizeSensitiveGroups(values),
          source,
          'confirmed',
        );
      } else if (
        input.path === 'displayName' ||
        input.path === 'provinceCode' ||
        input.path === 'communeCode'
      ) {
        setProfileDraftField(
          targetInput,
          input.path,
          input.value,
          source,
          'confirmed',
        );
      } else {
        throw badRequest(
          'INVALID_HOUSEHOLD_PROFILE_FIELD',
          'Trường hồ sơ hộ không hợp lệ.',
        );
      }
      recomputeMissingRequired(inputs);
      // Continue through the shared persist/recompute block below.
    } else if (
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
      targetInput.payload.catalogStatus = speciesCatalogStatus(true);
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
        await this.optionsForMissing(
          actor.householdId,
          missing,
          carePlanUnitId(inputs),
        ),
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

    const applicationDrafts = drafts.filter(
      (draft) => draft.payload.intent === 'record_input_application',
    );
    const preparedByDraftId = new Map<string, PreparedApplication>();
    for (const draft of applicationDrafts) {
      const payload = draft.payload;
      const actionType = String(payload.eventType ?? '').toUpperCase();
      const prepared = await this.safety.evaluateForCapture(actor.householdId, {
        unitId: typeof payload.unitId === 'string' ? payload.unitId : undefined,
        siteId: typeof payload.siteId === 'string' ? payload.siteId : undefined,
        productKey:
          typeof payload.productKey === 'string'
            ? payload.productKey
            : undefined,
        productVersion:
          typeof payload.productVersion === 'number'
            ? payload.productVersion
            : undefined,
        outputType:
          typeof payload.outputType === 'string'
            ? (payload.outputType.toUpperCase() as OutputType)
            : undefined,
        appliedAt:
          typeof payload.appliedAt === 'string' ? payload.appliedAt : undefined,
        quantity:
          typeof payload.quantity === 'string' ? payload.quantity : undefined,
        actionType,
      });
      const blockingReasons: string[] = [
        REASON.PRODUCT_REQUIRED,
        REASON.PRODUCT_NOT_FOUND,
        REASON.PRODUCT_NOT_APPROVED,
        REASON.APPLIED_AT_REQUIRED,
        REASON.OUTPUT_TYPE_REQUIRED,
      ];
      const hasBlockingReason = prepared.decision.reasonCodes.some((code) =>
        blockingReasons.includes(code),
      );
      if (prepared.decision.verdict === 'C' || hasBlockingReason) {
        const rejectedCheck = await this.safety.recordRejectedCheck(actor, {
          unitId: prepared.unitId,
          siteId: prepared.siteId,
          actionType,
          prepared,
        });
        if (prepared.decision.verdict === 'C') {
          throw unprocessable(
            'SAFETY_CONTRAINDICATED',
            'Sản phẩm bị chống chỉ định cho đối tượng/sản phẩm thu hoạch này; không ghi nhận bón/phun.',
            {
              checkId: rejectedCheck.id,
              verdict: rejectedCheck.verdict,
              reasonCodes: rejectedCheck.reasonCodes,
            },
          );
        }
        throw badRequest(
          'SAFETY_DATA_REQUIRED',
          'Thiếu dữ liệu an toàn bắt buộc hoặc sản phẩm chưa được duyệt; chưa ghi nhận bón/phun.',
          {
            checkId: rejectedCheck.id,
            verdict: rejectedCheck.verdict,
            reasonCodes: rejectedCheck.reasonCodes,
          },
        );
      }
      if (prepared.decision.appliedAt) {
        draft.payload.occurredAt = prepared.decision.appliedAt.toISOString();
        draft.payload.timePrecision =
          prepared.decision.timePrecision ?? 'EXACT';
      }
      preparedByDraftId.set(draft.id ?? '', prepared);
    }

    const { household } = await this.households.getHousehold(actor.householdId);
    const householdDrafts = drafts.filter(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    let householdPatch: Record<string, unknown> | null = null;
    if (householdDrafts.length > 0) {
      const rawPatch: Record<string, unknown> = {};
      for (const draft of householdDrafts) {
        for (const field of HOUSEHOLD_PROFILE_FIELDS) {
          if (draft.payload[field] !== undefined) {
            rawPatch[field] = draft.payload[field];
          }
        }
      }
      householdPatch = normalizeHouseholdProfilePatch(rawPatch) as Record<
        string,
        unknown
      >;
    }
    const effectiveLocation = {
      provinceCode:
        typeof householdPatch?.provinceCode === 'string'
          ? householdPatch.provinceCode
          : household.provinceCode,
      communeCode:
        typeof householdPatch?.communeCode === 'string'
          ? householdPatch.communeCode
          : household.communeCode,
    };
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
        const createdRefs: unknown[] = [];
        let farmRefs: CreatedRef[] = [];
        const farmDrafts = drafts.filter(
          (draft) =>
            draft.entityType !== 'CARE_PLAN' &&
            draft.entityType !== 'HOUSEHOLD_PROFILE',
        );
        const careDrafts = drafts.filter(
          (draft) => draft.entityType === 'CARE_PLAN',
        );
        if (farmDrafts.length > 0) {
          const bundle: BundleDraft[] = farmDrafts.map((draft) => ({
            id: draft.id ?? '',
            entityType: draft.entityType as BundleDraft['entityType'],
            operation: draft.operation,
            ...(draft.targetId ? { targetId: draft.targetId } : {}),
            ...(typeof draft.baseVersion === 'number'
              ? { baseVersion: draft.baseVersion }
              : {}),
            payload: draft.payload,
            fieldProvenance: draft.fieldProvenance,
          }));
          farmRefs = await this.records.commitCaptureBundle(tx, {
            sessionId,
            householdId: actor.householdId,
            actorId: actor.accountId,
            source: 'VOICE_CAPTURE',
            location: effectiveLocation,
            drafts: bundle,
          });
          createdRefs.push(...farmRefs);
        }
        if (householdPatch) {
          await tx.household.update({
            where: { id: actor.householdId },
            data: householdPatch as Prisma.HouseholdUpdateInput,
          });
          for (const draft of householdDrafts) {
            createdRefs.push({
              draftId: draft.id ?? '',
              entityType: 'HOUSEHOLD_PROFILE',
              id: actor.householdId,
            });
          }
        }
        for (const draft of applicationDrafts) {
          const prepared = preparedByDraftId.get(draft.id ?? '');
          const eventId = farmRefs.find(
            (ref) => ref.draftId === draft.id && ref.entityType === 'EVENT_LOG',
          )?.id;
          if (!prepared || !eventId) continue;
          const unitId =
            typeof draft.payload.unitId === 'string'
              ? draft.payload.unitId
              : prepared.unitId;
          if (!unitId) {
            throw badRequest(
              'APPLICATION_TARGET_REQUIRED',
              'Cần chọn đơn vị sản xuất để ghi nhận bón/phun.',
            );
          }
          const siteId =
            typeof draft.payload.siteId === 'string'
              ? draft.payload.siteId
              : prepared.siteId;
          const actionType = String(
            draft.payload.eventType ?? '',
          ).toUpperCase();
          const check = await this.safety.recordApplicationCheck(
            tx,
            actor.accountId,
            {
              householdId: actor.householdId,
              unitId,
              siteId,
              checkType: 'PRE_ACTION',
              actionType,
              sourceEventId: eventId,
              prepared,
            },
          );
          const window = await this.safety.openWindowForApplication(tx, {
            householdId: actor.householdId,
            unitId,
            sourceEventId: eventId,
            prepared,
          });
          await this.outbox.add(tx, {
            type: 'safety.application.recorded',
            aggregateId: eventId,
            householdId: actor.householdId,
            payload: {
              eventId,
              checkId: check.id,
              unitId,
              siteId: siteId ?? null,
              outputType: prepared.decision.outputType ?? null,
              productKey: prepared.decision.productKey ?? null,
              productVersion: prepared.decision.productVersion ?? null,
              appliedAt: prepared.decision.appliedAt
                ? prepared.decision.appliedAt.toISOString()
                : null,
              withholdDays: prepared.decision.withholdDays ?? null,
              verdict: check.verdict,
              reasonCodes: check.reasonCodes,
            },
          });
          if (window) {
            await this.outbox.add(tx, {
              type: 'safety.window.opened',
              aggregateId: window.id,
              householdId: actor.householdId,
              payload: {
                windowId: window.id,
                sourceEventId: eventId,
                eventId,
                unitId,
                outputType: window.outputType,
                productKey: window.productKey,
                productVersion: window.productVersion,
                withholdDays: window.withholdDays,
                appliedAt: window.appliedAt.toISOString(),
                safeFrom: window.safeFrom.toISOString(),
                policyVersion: window.policyVersion,
              },
            });
          }
        }
        for (const careDraft of careDrafts) {
          createdRefs.push(
            await this.carePlanning.commitCaptureDraft(tx, {
              householdId: actor.householdId,
              actorId: actor.accountId,
              captureSessionId: sessionId,
              draft: careDraft,
            }),
          );
        }
        const createdCommit = await tx.captureCommit.create({
          data: {
            id: commitId,
            sessionId,
            householdId: actor.householdId,
            draftVersion: input.draftVersion,
            idempotencyKey: input.idempotencyKey,
            status: 'COMMITTED',
            createdRefs: createdRefs as Prisma.InputJsonValue,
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
            ...(householdPatch
              ? {
                  householdProfile: {
                    changedFields: Object.keys(householdPatch),
                  },
                }
              : {}),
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

  private async buildInputApplicationDraft(
    ctx: BuildContext,
  ): Promise<CaptureDraftInput[]> {
    const normalized = normalizeText(ctx.text);
    const eventType = detectInputEventType(normalized);
    let unitId =
      typeof ctx.sessionContext.unitId === 'string'
        ? ctx.sessionContext.unitId
        : undefined;
    let siteId =
      typeof ctx.sessionContext.siteId === 'string'
        ? ctx.sessionContext.siteId
        : undefined;
    let targetSource: FieldProvenance['source'] = 'context';
    let matchedUnit = unitId
      ? (ctx.units.find((unit) => unit.id === unitId) ?? null)
      : null;
    if (!unitId && !siteId) {
      matchedUnit = matchCareUnitByText(ctx.units, ctx.text);
      if (matchedUnit) {
        unitId = matchedUnit.id;
        siteId = matchedUnit.siteId;
        targetSource = ctx.source;
      }
    } else if (matchedUnit && !siteId) {
      siteId = matchedUnit.siteId;
    }
    const product = await this.products.findApprovedProductByText(ctx.text);
    const applied = parseAppliedAtFromText(ctx.text, new Date());
    const domainOutputType = inferOutputTypeFromDomain(matchedUnit?.domain);
    const productOutputType = inferProductOutputType(product);
    const textOutputType = inferOutputTypeFromText(ctx.text);
    const outputType = domainOutputType ?? productOutputType ?? textOutputType;
    const quantity = parseQuantityFromText(normalized);
    const provenance: FieldProvenance[] = [
      {
        path: 'eventType',
        value: eventType,
        source: ctx.source,
        status: 'confirmed',
        confidence: ctx.confidence,
      },
    ];
    if (unitId) {
      provenance.push({
        path: 'unitId',
        value: unitId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    }
    if (siteId) {
      provenance.push({
        path: 'siteId',
        value: siteId,
        source: targetSource,
        status: targetSource === 'context' ? 'auto' : 'confirmed',
      });
    }
    if (product) {
      provenance.push(
        {
          path: 'productKey',
          value: product.productKey,
          source: ctx.source,
          status: 'confirmed',
          confidence: ctx.confidence,
        },
        {
          path: 'productVersion',
          value: product.version,
          source: ctx.source,
          status: 'confirmed',
        },
        {
          path: 'productText',
          value: product.name,
          source: ctx.source,
          status: 'confirmed',
        },
      );
    }
    if (applied) {
      provenance.push(
        {
          path: 'appliedAt',
          value: applied.value,
          source: ctx.source,
          status: 'confirmed',
        },
        {
          path: 'timePrecision',
          value: applied.timePrecision,
          source: ctx.source,
          status: 'confirmed',
        },
      );
    }
    if (outputType) {
      provenance.push({
        path: 'outputType',
        value: outputType,
        source:
          textOutputType && !domainOutputType && !productOutputType
            ? ctx.source
            : matchedUnit || product
              ? 'context'
              : 'default',
        status: 'auto',
      });
    }
    if (quantity) {
      provenance.push({
        path: 'quantity',
        value: quantity,
        source: ctx.source,
        status: 'approx',
      });
    }
    const body: Record<string, unknown> = {
      ...(product
        ? {
            productKey: product.productKey,
            productVersion: product.version,
            productText: product.name,
          }
        : { productText: ctx.text }),
      ...(outputType ? { outputType } : {}),
      ...(applied
        ? {
            appliedAt: applied.value,
            timePrecision: applied.timePrecision,
          }
        : {}),
      ...(quantity ? { quantity } : {}),
      note: ctx.text,
    };
    const draft: CaptureDraftInput = {
      operation: 'CREATE',
      entityType: 'EVENT_LOG',
      payload: {
        intent: 'record_input_application',
        eventType,
        ...(unitId ? { unitId } : {}),
        ...(siteId ? { siteId } : {}),
        ...(product
          ? {
              productKey: product.productKey,
              productVersion: product.version,
              productText: product.name,
            }
          : { productText: ctx.text }),
        ...(applied
          ? {
              appliedAt: applied.value,
              timePrecision: applied.timePrecision,
              occurredAt: applied.at.toISOString(),
            }
          : {}),
        ...(outputType ? { outputType } : {}),
        ...(quantity ? { quantity } : {}),
        note: ctx.text,
        body,
      },
      fieldProvenance: provenance,
      missingRequired: [],
      missingRecommended: quantity ? [] : ['quantity'],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([draft]);
    return [draft];
  }

  private async buildDrafts(ctx: BuildContext): Promise<CaptureDraftInput[]> {
    if (ctx.intent === 'record_input_application') {
      return this.buildInputApplicationDraft(ctx);
    }
    if (
      ctx.intent === 'declare_farm_profile' ||
      ctx.intent === 'update_farm_profile'
    ) {
      return this.buildFarmProfileDrafts(ctx);
    }
    if (
      ctx.intent === 'onboarding_conversation' ||
      ctx.intent === 'update_household_profile'
    ) {
      return this.buildHouseholdProfileDrafts(ctx);
    }
    const slots = ctx.item.slots ?? {};
    if (ctx.intent === 'request_care_plan') {
      return [
        await this.carePlanning.buildCaptureDraft({
          householdId: ctx.householdId,
          text: ctx.text,
          ...(typeof ctx.sessionContext.unitId === 'string'
            ? { requestedUnitId: ctx.sessionContext.unitId }
            : {}),
          ...(typeof slots.speciesLabel === 'string' &&
          slots.speciesLabel.trim()
            ? { speciesLabel: slots.speciesLabel }
            : {}),
          source: ctx.source,
          confidence: ctx.confidence,
        }),
      ];
    }
    if (ctx.intent === 'create_crop_planting') {
      const candidates = await this.catalog.resolveSpeciesText(ctx.text);
      const catalogSpecies =
        candidates.length === 1 && !candidates[0].isGeneric
          ? candidates[0]
          : null;
      const rawLabel =
        typeof slots.speciesLabel === 'string' ? slots.speciesLabel.trim() : '';
      const rawId =
        typeof slots.speciesId === 'string' ? slots.speciesId.trim() : '';
      const speciesLabel = catalogSpecies?.name ?? rawLabel;
      const speciesId = catalogSpecies?.speciesId ?? (rawLabel ? '' : rawId);
      const catalogStatus = speciesCatalogStatus(Boolean(catalogSpecies));
      const areaRaw = slots.areaM2;
      const areaM2 = typeof areaRaw === 'number' ? areaRaw : undefined;
      const siteTypeRaw = slots.siteType;
      const siteType = typeof siteTypeRaw === 'string' ? siteTypeRaw : 'LUONG';
      const now = new Date().toISOString();
      const siteName = `${SITE_TYPE_LABEL[siteType] ?? 'Luống'} ${speciesLabel || 'mới'}`;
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
      if (speciesLabel) {
        if (speciesId) {
          provenance.push({
            path: 'speciesId',
            value: speciesId,
            source: ctx.source,
            status: 'auto',
            confidence: ctx.confidence,
          });
        }
        provenance.push({
          path: 'speciesLabel',
          value: speciesLabel,
          source: ctx.source,
          status: 'auto',
          confidence: ctx.confidence,
        });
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
            ...(speciesLabel
              ? {
                  ...(speciesId ? { speciesId } : {}),
                  speciesLabel,
                  catalogStatus,
                }
              : {}),
            startDate: now,
          },
          fieldProvenance: provenance.filter((entry) =>
            ['speciesId', 'speciesLabel', 'startDate'].includes(entry.path),
          ),
          missingRequired: speciesLabel ? [] : ['species'],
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

    const eventTypeRaw = slots.eventType;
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
      const matched = matchCareUnitByText(ctx.units, ctx.text);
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

  private async buildHouseholdProfileDrafts(
    ctx: BuildContext,
  ): Promise<CaptureDraftInput[]> {
    const slots = ctx.item.slots ?? {};
    const parsed = householdSlotsFromText(ctx.text);
    const payload: Record<string, unknown> = {
      intent: ctx.intent,
      rawText: ctx.text,
    };
    const provenance: FieldProvenance[] = [];
    const addField = (
      path: string,
      value: unknown,
      status: 'auto' | 'confirmed' = 'auto',
    ) => {
      payload[path] = value;
      provenance.push({
        path,
        value,
        source: ctx.source,
        status,
        confidence: ctx.confidence,
      });
    };
    const displayName =
      typeof slots.displayName === 'string' && slots.displayName.trim()
        ? slots.displayName.trim()
        : typeof parsed.displayName === 'string'
          ? parsed.displayName
          : undefined;
    if (displayName) addField('displayName', displayName);
    const goalsRaw = Array.isArray(slots.goals)
      ? slots.goals
      : Array.isArray(parsed.goals)
        ? parsed.goals
        : undefined;
    if (goalsRaw) {
      const goals = normalizeHouseholdGoals(goalsRaw);
      if (goals.length > 0) addField('goals', goals);
    }
    const groupsRaw = Array.isArray(slots.sensitiveGroups)
      ? slots.sensitiveGroups
      : Array.isArray(parsed.sensitiveGroups)
        ? parsed.sensitiveGroups
        : undefined;
    if (groupsRaw) {
      const groups = normalizeSensitiveGroups(groupsRaw);
      if (groups.length > 0) addField('sensitiveGroups', groups);
    }
    const slotProvince =
      typeof slots.provinceCode === 'string' ? slots.provinceCode.trim() : '';
    const slotCommune =
      typeof slots.communeCode === 'string' ? slots.communeCode.trim() : '';
    if (slotProvince && slotCommune) {
      addField('provinceCode', slotProvince.toUpperCase());
      addField('communeCode', slotCommune.toUpperCase());
    } else {
      const resolved = await this.resolveLocationFromText(ctx.text);
      if (resolved) {
        addField('provinceCode', resolved.provinceCode);
        addField('communeCode', resolved.communeCode);
      }
    }
    const draft: CaptureDraftInput = {
      operation: 'UPDATE',
      entityType: 'HOUSEHOLD_PROFILE',
      targetId: ctx.householdId,
      payload,
      fieldProvenance: provenance,
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([draft]);
    const drafts: CaptureDraftInput[] = [draft];
    if (ctx.intent === 'onboarding_conversation') {
      const plantingCtx: BuildContext = {
        ...ctx,
        intent: 'create_crop_planting',
        item: { ...ctx.item, intent: 'create_crop_planting' },
      };
      const planting = await this.buildDrafts(plantingCtx);
      drafts.push(...planting);
    }
    return drafts;
  }

  private async buildFarmProfileDrafts(
    ctx: BuildContext,
  ): Promise<CaptureDraftInput[]> {
    const slots = ctx.item.slots ?? {};
    const fields: Record<string, unknown> = {};
    const provenance: FieldProvenance[] = [];
    const addField = (path: string, value: unknown) => {
      fields[path] = value;
      provenance.push({
        path,
        value,
        source: ctx.source,
        status: 'auto',
        confidence: ctx.confidence,
      });
    };
    const textFields = profileSlotsFromText(ctx.text);
    const stringFields = [
      'displayName',
      'purpose',
      'soilType',
      'soilNotes',
      'baselineInputNote',
      'waterSource',
    ] as const;
    for (const field of stringFields) {
      const slotValue = slots[field];
      const textValue = textFields[field];
      const raw =
        typeof slotValue === 'string'
          ? slotValue
          : typeof textValue === 'string'
            ? textValue
            : undefined;
      const trimmed = raw?.trim();
      if (trimmed) addField(field, trimmed);
    }
    const areaCandidate =
      typeof slots.areaM2 === 'number'
        ? slots.areaM2
        : typeof textFields.areaM2 === 'number'
          ? textFields.areaM2
          : undefined;
    if (
      typeof areaCandidate === 'number' &&
      Number.isFinite(areaCandidate) &&
      areaCandidate > 0
    ) {
      addField('areaM2', areaCandidate);
    }
    const expectedStartRaw =
      typeof slots.expectedStartAt === 'string'
        ? slots.expectedStartAt
        : typeof textFields.expectedStartAt === 'string'
          ? textFields.expectedStartAt
          : undefined;
    if (expectedStartRaw) {
      const parsed = new Date(expectedStartRaw);
      if (!Number.isNaN(parsed.getTime())) {
        addField('expectedStartAt', parsed.toISOString());
      }
    }
    const slotProvince =
      typeof slots.provinceCode === 'string' ? slots.provinceCode.trim() : '';
    const slotCommune =
      typeof slots.communeCode === 'string' ? slots.communeCode.trim() : '';
    if (slotProvince && slotCommune) {
      addField('provinceCode', slotProvince.toUpperCase());
      addField('communeCode', slotCommune.toUpperCase());
    } else {
      const resolved = await this.resolveLocationFromText(ctx.text);
      if (resolved) {
        addField('provinceCode', resolved.provinceCode);
        addField('communeCode', resolved.communeCode);
      }
    }
    const profilePayload = Object.fromEntries(
      Object.entries(fields).filter(([key]) =>
        (FARM_PROFILE_FIELDS as readonly string[]).includes(key),
      ),
    );
    const farm = await this.records.findProfileFarm(
      ctx.householdId,
      typeof ctx.sessionContext.farmId === 'string'
        ? ctx.sessionContext.farmId
        : undefined,
    );
    // A declare for a household that already owns a profile updates that farm
    // instead of creating a hidden second farm.
    if (ctx.intent === 'declare_farm_profile' && !farm) {
      const draft: CaptureDraftInput = {
        operation: 'CREATE',
        entityType: 'FARM_PROFILE',
        payload: { intent: 'declare_farm_profile', ...profilePayload },
        fieldProvenance: provenance,
        missingRequired: [],
        missingRecommended: [],
        warnings: [],
        status: 'DRAFT',
      };
      recomputeMissingRequired([draft]);
      return [draft];
    }
    const draft: CaptureDraftInput = {
      operation: 'UPDATE',
      entityType: 'FARM_PROFILE',
      ...(farm ? { targetId: farm.id, baseVersion: farm.profileVersion } : {}),
      payload: { intent: 'update_farm_profile', ...profilePayload },
      fieldProvenance: provenance,
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT',
    };
    recomputeMissingRequired([draft]);
    return [draft];
  }

  private async resolveLocationFromText(
    text: string,
  ): Promise<{ provinceCode: string; communeCode: string } | null> {
    const resolution = await this.catalog.resolveLocationText(text);
    return resolution.match
      ? {
          provinceCode: resolution.match.provinceCode,
          communeCode: resolution.match.communeCode,
        }
      : null;
  }

  private latestAssistantOptions(
    turns: CaptureTurn[],
  ): Array<{ value: string; label: string }> {
    const latest = [...turns]
      .reverse()
      .find((turn) => turn.role === 'ASSISTANT');
    const meta = asRecord(latest?.extractedSlots);
    if (!Array.isArray(meta.options)) return [];
    return meta.options
      .map((option) => asRecord(option))
      .filter((option) => Object.keys(option).length > 0)
      .map((option) => ({
        value: String(option.value ?? ''),
        label: String(option.label ?? option.value ?? ''),
      }))
      .filter((option) => option.value || option.label);
  }

  private applySpeciesToDrafts(
    drafts: CaptureDraftInput[],
    species: SpeciesCandidate,
    source: 'user_voice' | 'user_text' | 'user_chip',
  ): boolean {
    const unitDraft = drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    if (!unitDraft) return false;
    unitDraft.payload.speciesId = species.speciesId;
    unitDraft.payload.speciesLabel = species.name;
    unitDraft.payload.catalogStatus = speciesCatalogStatus(true);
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
    return true;
  }

  private async applyClarificationReply(
    drafts: CaptureDraftInput[],
    text: string,
    source: 'user_voice' | 'user_text' | 'user_chip',
    units: BuildContext['units'],
    extractedItems: ExtractedIntent[] = [],
    householdId?: string,
    previousOptions: Array<{ value: string; label: string }> = [],
  ): Promise<boolean> {
    const missing = computeMissingRequired(drafts);
    let changed = false;
    const careDraft = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
    if (
      careDraft &&
      householdId &&
      (missing.includes('target') ||
        missing.includes('template') ||
        missing.includes('startDate'))
    ) {
      const matched = matchCareUnitByText(units, text);
      const existingUnitId =
        typeof careDraft.payload.unitId === 'string' &&
        careDraft.payload.unitId.trim()
          ? careDraft.payload.unitId
          : undefined;
      const requestedUnitId = matched?.id ?? existingUnitId;
      const before = JSON.stringify(careDraft.payload);
      const rebuilt = await this.carePlanning.buildCaptureDraft({
        householdId,
        text,
        ...(requestedUnitId ? { requestedUnitId } : {}),
        source,
        confidence: 1,
      });
      careDraft.payload = rebuilt.payload;
      careDraft.fieldProvenance = rebuilt.fieldProvenance;
      careDraft.missingRequired = rebuilt.missingRequired;
      careDraft.missingRecommended = rebuilt.missingRecommended;
      careDraft.warnings = rebuilt.warnings;
      if (
        before !== JSON.stringify(careDraft.payload) ||
        rebuilt.missingRequired.length !== missing.length
      ) {
        changed = true;
      }
    }
    if (missing.includes('species')) {
      const candidates = await this.catalog.resolveSpeciesText(text);
      let species: SpeciesCandidate | null =
        candidates.length === 1 && !candidates[0].isGeneric
          ? candidates[0]
          : null;
      if (!species && isAffirmativeReply(text)) {
        const option = previousOptions.find((item) => item.label.trim());
        if (option) {
          const entries = await this.catalog.resolveAlias(
            option.label || option.value,
          );
          const entry = entries.find(
            (item) => item.kind === 'SPECIES' && !item.isGeneric,
          );
          if (entry) {
            species = {
              speciesId: entry.code ?? entry.id,
              name: entry.name,
              isGeneric: entry.isGeneric,
              matchedAlias: entry.name,
            };
          }
        }
      }
      if (species && this.applySpeciesToDrafts(drafts, species, source)) {
        changed = true;
      }
    }
    if (missing.includes('target')) {
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      const matched = matchCareUnitByText(units, text);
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
        if (
          eventDraft.payload.intent === 'record_input_application' &&
          !eventDraft.payload.outputType
        ) {
          const outputType = inferOutputTypeFromDomain(matched.domain);
          if (outputType) {
            eventDraft.payload.outputType = outputType;
            eventDraft.fieldProvenance.push({
              path: 'outputType',
              value: outputType,
              source: 'context',
              status: 'auto',
            });
          }
        }
        changed = true;
      }
    }
    const applicationDraft = drafts.find(
      (draft) => draft.payload.intent === 'record_input_application',
    );
    if (applicationDraft && missing.includes('product')) {
      const product = await this.products.findApprovedProductByText(text);
      if (product) {
        applicationDraft.payload.productKey = product.productKey;
        applicationDraft.payload.productVersion = product.version;
        applicationDraft.payload.productText = product.name;
        applicationDraft.fieldProvenance.push(
          {
            path: 'productKey',
            value: product.productKey,
            source,
            status: 'confirmed',
          },
          {
            path: 'productVersion',
            value: product.version,
            source,
            status: 'confirmed',
          },
          {
            path: 'productText',
            value: product.name,
            source,
            status: 'confirmed',
          },
        );
        if (!applicationDraft.payload.outputType) {
          const outputType = inferProductOutputType(product);
          if (outputType) {
            applicationDraft.payload.outputType = outputType;
            applicationDraft.fieldProvenance.push({
              path: 'outputType',
              value: outputType,
              source: 'context',
              status: 'auto',
            });
          }
        }
        changed = true;
      }
    }
    if (applicationDraft && missing.includes('appliedAt')) {
      const applied = parseAppliedAtFromText(text, new Date());
      if (applied) {
        applicationDraft.payload.appliedAt = applied.value;
        applicationDraft.payload.timePrecision = applied.timePrecision;
        applicationDraft.payload.occurredAt = applied.at.toISOString();
        applicationDraft.fieldProvenance.push(
          {
            path: 'appliedAt',
            value: applied.value,
            source,
            status: 'confirmed',
          },
          {
            path: 'timePrecision',
            value: applied.timePrecision,
            source,
            status: 'confirmed',
          },
        );
        changed = true;
      }
    }
    if (applicationDraft && missing.includes('outputType')) {
      const outputType = inferOutputTypeFromText(text);
      if (outputType) {
        applicationDraft.payload.outputType = outputType;
        applicationDraft.fieldProvenance.push({
          path: 'outputType',
          value: outputType,
          source,
          status: 'confirmed',
        });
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
    const householdDraft = drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (householdDraft) {
      const resolved = await this.resolveLocationFromText(text);
      if (resolved) {
        setProfileDraftField(
          householdDraft,
          'provinceCode',
          resolved.provinceCode,
          source,
          'confirmed',
        );
        setProfileDraftField(
          householdDraft,
          'communeCode',
          resolved.communeCode,
          source,
          'confirmed',
        );
        changed = true;
      }
      const shouldParseFields =
        missing.includes('householdProfileUpdate') ||
        householdDraft.payload.intent === 'update_household_profile' ||
        householdDraft.payload.intent === 'onboarding_conversation';
      if (shouldParseFields) {
        const fromExtraction: Record<string, unknown> = {};
        for (const item of extractedItems) {
          if (!item.slots) continue;
          for (const key of [
            'displayName',
            'goals',
            'sensitiveGroups',
            'provinceCode',
            'communeCode',
          ]) {
            if (item.slots[key] !== undefined)
              fromExtraction[key] = item.slots[key];
          }
        }
        const parsed = householdSlotsFromText(text);
        const candidate: Record<string, unknown> = {
          ...parsed,
          ...fromExtraction,
        };
        if (
          typeof candidate.displayName === 'string' &&
          candidate.displayName.trim()
        ) {
          setProfileDraftField(
            householdDraft,
            'displayName',
            candidate.displayName.trim(),
            source,
            'confirmed',
          );
          changed = true;
        }
        if (Array.isArray(candidate.goals)) {
          const goals = normalizeHouseholdGoals(candidate.goals);
          if (goals.length > 0) {
            setProfileDraftField(
              householdDraft,
              'goals',
              goals,
              source,
              'confirmed',
            );
            changed = true;
          }
        }
        if (Array.isArray(candidate.sensitiveGroups)) {
          const groups = normalizeSensitiveGroups(candidate.sensitiveGroups);
          if (groups.length > 0) {
            setProfileDraftField(
              householdDraft,
              'sensitiveGroups',
              groups,
              source,
              'confirmed',
            );
            changed = true;
          }
        }
        if (candidate.provinceCode && candidate.communeCode) {
          const patch = normalizeHouseholdProfilePatch({
            provinceCode: candidate.provinceCode,
            communeCode: candidate.communeCode,
          });
          setProfileDraftField(
            householdDraft,
            'provinceCode',
            patch.provinceCode,
            source,
            'confirmed',
          );
          setProfileDraftField(
            householdDraft,
            'communeCode',
            patch.communeCode,
            source,
            'confirmed',
          );
          changed = true;
        }
      }
    }
    const profileDraft = drafts.find(
      (draft) => draft.entityType === 'FARM_PROFILE',
    );
    if (profileDraft) {
      if (missing.includes('profile') && isAffirmativeReply(text)) {
        profileDraft.operation = 'CREATE';
        delete profileDraft.targetId;
        delete profileDraft.baseVersion;
        profileDraft.payload.intent = 'declare_farm_profile';
        changed = true;
      }
      if (missing.includes('farmName')) {
        const name = farmNameFromReply(text);
        if (name) {
          setProfileDraftField(
            profileDraft,
            'displayName',
            name,
            source,
            'confirmed',
          );
          changed = true;
        }
      }
      if (missing.includes('location')) {
        const resolved = await this.resolveLocationFromText(text);
        if (resolved) {
          setProfileDraftField(
            profileDraft,
            'provinceCode',
            resolved.provinceCode,
            source,
            'confirmed',
          );
          setProfileDraftField(
            profileDraft,
            'communeCode',
            resolved.communeCode,
            source,
            'confirmed',
          );
          changed = true;
        }
      }
      if (missing.includes('profileUpdate')) {
        const slotsFromExtraction: Record<string, unknown> = {};
        for (const item of extractedItems) {
          if (!item.slots) continue;
          Object.assign(slotsFromExtraction, item.slots);
        }
        const parsed = profileSlotsFromText(text);
        const candidate: Record<string, unknown> = {
          ...parsed,
          ...slotsFromExtraction,
        };
        for (const field of [
          'displayName',
          'areaM2',
          'purpose',
          'soilType',
          'soilNotes',
          'baselineInputNote',
          'waterSource',
        ]) {
          const value = candidate[field];
          if (typeof value === 'string' && value.trim() && field !== 'areaM2') {
            setProfileDraftField(
              profileDraft,
              field,
              value.trim(),
              source,
              'confirmed',
            );
            changed = true;
          } else if (
            field === 'areaM2' &&
            typeof value === 'number' &&
            Number.isFinite(value) &&
            value > 0
          ) {
            setProfileDraftField(
              profileDraft,
              field,
              value,
              source,
              'confirmed',
            );
            changed = true;
          }
        }
        const resolved = await this.resolveLocationFromText(text);
        if (resolved) {
          setProfileDraftField(
            profileDraft,
            'provinceCode',
            resolved.provinceCode,
            source,
            'confirmed',
          );
          setProfileDraftField(
            profileDraft,
            'communeCode',
            resolved.communeCode,
            source,
            'confirmed',
          );
          changed = true;
        }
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
    // Options for a missing CARE_PLAN template carry unit ids as values, even
    // when a client cannot derive a specific chip slot. Prefer an exact unit
    // id over slot/label interpretation.
    const careDraft = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
    if (careDraft && typeof chip.value === 'string' && chip.value.trim()) {
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === chip.value);
      if (unit) {
        return this.applyCarePlanUnitChip(
          drafts,
          careDraft,
          unit.id,
          householdId,
        );
      }
    }
    const householdDraft = drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (householdDraft) {
      if (chip.slot === 'householdLocation' || chip.slot === 'location') {
        const resolved = await this.resolveLocationFromText(
          String(chip.value ?? chip.label ?? ''),
        );
        if (!resolved) return false;
        setProfileDraftField(
          householdDraft,
          'provinceCode',
          resolved.provinceCode,
          'user_chip',
          'confirmed',
        );
        setProfileDraftField(
          householdDraft,
          'communeCode',
          resolved.communeCode,
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
      if (chip.slot === 'householdGoal' || chip.slot === 'householdGoals') {
        const values = Array.isArray(chip.value) ? chip.value : [chip.value];
        const goals = normalizeHouseholdGoals(values);
        if (goals.length === 0) return false;
        setProfileDraftField(
          householdDraft,
          'goals',
          goals,
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
      if (
        chip.slot === 'householdSensitiveGroup' ||
        chip.slot === 'householdSensitiveGroups'
      ) {
        const values = Array.isArray(chip.value) ? chip.value : [chip.value];
        const groups = normalizeSensitiveGroups(values);
        if (groups.length === 0) return false;
        setProfileDraftField(
          householdDraft,
          'sensitiveGroups',
          groups,
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
      if (chip.slot === 'householdDisplayName') {
        if (typeof chip.value !== 'string' || !chip.value.trim()) return false;
        setProfileDraftField(
          householdDraft,
          'displayName',
          chip.value.trim(),
          'user_chip',
          'confirmed',
        );
        recomputeMissingRequired(drafts);
        return true;
      }
    }
    if (chip.slot === 'species') {
      const entry = await this.catalog.resolveAlias(String(chip.value));
      const speciesEntry = entry.find((e) => e.kind === 'SPECIES');
      if (!speciesEntry) return false;
      return this.applyClarificationReply(
        drafts,
        speciesEntry.name,
        'user_chip',
        await this.loadUnits(householdId),
        [],
        householdId,
      );
    }
    if (chip.slot === 'target') {
      const units = await this.loadUnits(householdId);
      const unit = units.find((item) => item.id === chip.value);
      if (!unit) return false;
      if (careDraft) {
        return this.applyCarePlanUnitChip(
          drafts,
          careDraft,
          unit.id,
          householdId,
        );
      }
      const eventDraft = drafts.find(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      if (!eventDraft) return false;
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
      if (
        eventDraft.payload.intent === 'record_input_application' &&
        !eventDraft.payload.outputType
      ) {
        const outputType = inferOutputTypeFromDomain(unit.domain);
        if (outputType) eventDraft.payload.outputType = outputType;
      }
      recomputeMissingRequired(drafts);
      return true;
    }
    if (chip.slot === 'product') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      const product = await this.products.findProductByKey(String(chip.value));
      if (product?.status !== 'APPROVED') return false;
      applicationDraft.payload.productKey = product.productKey;
      applicationDraft.payload.productVersion = product.version;
      applicationDraft.payload.productText = product.name;
      applicationDraft.fieldProvenance.push(
        {
          path: 'productKey',
          value: product.productKey,
          source: 'user_chip',
          status: 'confirmed',
        },
        {
          path: 'productVersion',
          value: product.version,
          source: 'user_chip',
          status: 'confirmed',
        },
      );
      if (!applicationDraft.payload.outputType) {
        const outputType = inferProductOutputType(product);
        if (outputType) applicationDraft.payload.outputType = outputType;
      }
      recomputeMissingRequired(drafts);
      return true;
    }
    if (chip.slot === 'appliedAt') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      try {
        const parsed = parseSingleAppliedAt(String(chip.value));
        applicationDraft.payload.appliedAt = String(chip.value);
        applicationDraft.payload.timePrecision = parsed.timePrecision;
        applicationDraft.payload.occurredAt = parsed.appliedAt.toISOString();
        applicationDraft.fieldProvenance.push({
          path: 'appliedAt',
          value: chip.value,
          source: 'user_chip',
          status: 'confirmed',
        });
        recomputeMissingRequired(drafts);
        return true;
      } catch {
        return false;
      }
    }
    if (chip.slot === 'outputType') {
      const applicationDraft = drafts.find(
        (draft) => draft.payload.intent === 'record_input_application',
      );
      if (!applicationDraft) return false;
      const value = String(chip.value).toUpperCase();
      applicationDraft.payload.outputType = value;
      applicationDraft.fieldProvenance.push({
        path: 'outputType',
        value,
        source: 'user_chip',
        status: 'confirmed',
      });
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

  private async applyCarePlanUnitChip(
    drafts: CaptureDraftInput[],
    careDraft: CaptureDraftInput,
    unitId: string,
    householdId: string,
  ): Promise<boolean> {
    const rebuilt = await this.carePlanning.buildCaptureDraft({
      householdId,
      requestedUnitId: unitId,
      source: 'user_chip',
      confidence: 1,
    });
    careDraft.payload = rebuilt.payload;
    careDraft.fieldProvenance = rebuilt.fieldProvenance;
    careDraft.missingRequired = rebuilt.missingRequired;
    careDraft.missingRecommended = rebuilt.missingRecommended;
    careDraft.warnings = rebuilt.warnings;
    recomputeMissingRequired(drafts);
    return true;
  }

  private async optionsForMissing(
    householdId: string,
    missing: string[],
    excludeUnitId?: string,
    speciesHints: SpeciesCandidate[] = [],
  ): Promise<Array<{ value: string; label: string }>> {
    if (missing.includes('species')) {
      const species = await this.catalog.listSpecies(false);
      const ordered = new Map<string, string>();
      for (const item of [...speciesHints, ...species]) {
        if (!ordered.has(item.speciesId))
          ordered.set(item.speciesId, item.name);
      }
      return [...ordered.entries()]
        .slice(0, 5)
        .map(([value, label]) => ({ value, label }));
    }
    if (missing.includes('householdLocation')) {
      const [communes, provinces] = await Promise.all([
        this.catalog.list('COMMUNE'),
        this.catalog.list('PROVINCE'),
      ]);
      const provinceNames = new Map(
        provinces.map((entry) => [entry.code ?? '', entry.name]),
      );
      return communes.slice(0, 4).map((entry) => ({
        value: `${entry.parentCode ?? ''}|${entry.code ?? ''}`,
        label: `${entry.name}${entry.parentCode && provinceNames.get(entry.parentCode) ? `, ${provinceNames.get(entry.parentCode)}` : ''}`,
      }));
    }
    if (missing.includes('target')) {
      const units = await this.loadUnits(householdId);
      return units.slice(0, 5).map((item) => ({
        value: item.id,
        label: `${item.speciesLabel} - ${item.site.name}`,
      }));
    }
    if (missing.includes('template')) {
      const units = (await this.loadUnits(householdId)).filter(
        (item) => item.id !== excludeUnitId,
      );
      return units.slice(0, 5).map((item) => ({
        value: item.id,
        label: `${item.speciesLabel} - ${item.site.name}`,
      }));
    }
    if (missing.includes('eventType')) {
      return askForMissingSlot(['eventType']).options;
    }
    if (missing.includes('product')) {
      const products = await this.products.listApprovedProducts();
      const latest = new Map<string, (typeof products)[number]>();
      for (const product of products) {
        if (!latest.has(product.productKey)) {
          latest.set(product.productKey, product);
        }
      }
      return [...latest.values()].slice(0, 5).map((product) => ({
        value: product.productKey,
        label: product.name,
      }));
    }
    if (missing.includes('outputType')) {
      return askForMissingSlot(['outputType']).options;
    }
    return [];
  }

  /** Never trust client-sent screen context ids without household ownership. */
  private async sanitizeSessionContext(
    householdId: string,
    context: CaptureSessionContext,
    units: Array<{ id: string; siteId: string }>,
  ): Promise<CaptureSessionContext> {
    const cleaned: CaptureSessionContext = { ...context };
    if (cleaned.unitId && !units.some((unit) => unit.id === cleaned.unitId)) {
      delete cleaned.unitId;
    }
    if (cleaned.siteId) {
      const ownedByUnit = units.some((unit) => unit.siteId === cleaned.siteId);
      const owned =
        ownedByUnit ||
        Boolean(
          await this.prisma.site.findFirst({
            where: {
              id: cleaned.siteId,
              farm: { householdId },
            },
          }),
        );
      if (!owned) delete cleaned.siteId;
    }
    if (cleaned.farmId) {
      const owned = await this.prisma.farm.findFirst({
        where: { id: cleaned.farmId, householdId },
      });
      if (!owned) delete cleaned.farmId;
    }
    return cleaned;
  }

  private async loadUnits(householdId: string) {
    const units = await this.records.listUnits(householdId);
    return units.map((unit) => ({
      id: unit.id,
      speciesLabel: unit.speciesLabel,
      siteId: unit.siteId,
      domain: unit.domain,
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
        ...(draft.targetId ? { targetId: draft.targetId } : {}),
        ...(typeof draft.baseVersion === 'number'
          ? { baseVersion: draft.baseVersion }
          : {}),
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
      conversationId: session.conversationId,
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
        targetId: draft.targetId,
        baseVersion: draft.baseVersion,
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
  if (context.conversationId) result.conversationId = context.conversationId;
  return result;
}

function draftsToInputs(drafts: DbDraft[]): CaptureDraftInput[] {
  return drafts.map((draft) => ({
    id: draft.id,
    operation: draft.operation,
    entityType: draft.entityType,
    ...(draft.targetId ? { targetId: draft.targetId } : {}),
    ...(typeof draft.baseVersion === 'number'
      ? { baseVersion: draft.baseVersion }
      : {}),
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
    } else if (draft.entityType === 'HOUSEHOLD_PROFILE') {
      const details: string[] = [];
      if (
        typeof payload.displayName === 'string' &&
        payload.displayName.trim()
      ) {
        details.push(`họ tên ${payload.displayName.trim()}`);
      }
      if (
        typeof payload.provinceCode === 'string' &&
        typeof payload.communeCode === 'string'
      ) {
        details.push(`địa bàn ${payload.provinceCode}/${payload.communeCode}`);
      }
      if (Array.isArray(payload.goals) && payload.goals.length > 0) {
        details.push(
          `mục tiêu ${payload.goals.map((goal) => HOUSEHOLD_GOAL_LABEL[String(goal)] ?? String(goal)).join(', ')}`,
        );
      }
      if (
        Array.isArray(payload.sensitiveGroups) &&
        payload.sensitiveGroups.length > 0
      ) {
        details.push(
          `nhóm cần chú ý ${payload.sensitiveGroups.map((group) => SENSITIVE_GROUP_LABEL[String(group)] ?? String(group)).join(', ')}`,
        );
      }
      lines.push(
        `Cập nhật hồ sơ hộ${details.length ? `: ${details.join(', ')}` : ''}.`,
      );
    } else if (draft.entityType === 'FARM_PROFILE') {
      const name =
        typeof payload.displayName === 'string' ? payload.displayName : 'Vườn';
      const details: string[] = [];
      if (typeof payload.areaM2 === 'number') {
        details.push(`${payload.areaM2} m²`);
      }
      if (typeof payload.soilType === 'string') {
        details.push(`đất ${payload.soilType}`);
      }
      if (typeof payload.waterSource === 'string') {
        details.push(`nguồn nước ${payload.waterSource}`);
      }
      if (typeof payload.purpose === 'string') {
        details.push(`mục đích ${payload.purpose}`);
      }
      lines.push(
        draft.operation === 'UPDATE'
          ? `Cập nhật hồ sơ vườn${details.length ? `: ${details.join(', ')}` : ''}.`
          : `Lưu hồ sơ vườn ${name}${details.length ? ` (${details.join(', ')})` : ''}.`,
      );
    } else if (payload.intent === 'record_input_application') {
      const action =
        String(payload.eventType) === 'fertilizing' ? 'bón phân' : 'phun thuốc';
      const productLabel =
        typeof payload.productText === 'string'
          ? payload.productText
          : typeof payload.productKey === 'string'
            ? payload.productKey
            : 'sản phẩm';
      lines.push(
        `Ghi nhận ${action} ${productLabel} lúc ${String(payload.appliedAt ?? '')} cho đơn vị đã chọn (${String(payload.outputType ?? '')}).`,
      );
    } else if (draft.entityType === 'CARE_PLAN') {
      const tasks = Array.isArray(payload.tasks) ? payload.tasks : [];
      const species =
        typeof payload.speciesLabel === 'string' ? payload.speciesLabel : 'cây';
      const first = tasks.length
        ? String(asRecord(tasks[0]).dueDate ?? '')
        : '';
      const last = tasks.length
        ? String(asRecord(tasks[tasks.length - 1]).dueDate ?? '')
        : '';
      lines.push(
        `Kế hoạch chăm sóc ${species}: ${tasks.length} việc${
          first && last ? ` (${first} → ${last})` : ''
        }.`,
      );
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

function carePlanUnitId(drafts: CaptureDraftInput[]): string | undefined {
  const care = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
  const unitId = care?.payload.unitId;
  return typeof unitId === 'string' && unitId.trim() ? unitId : undefined;
}

function isAffirmativeReply(text: string): boolean {
  const normalized = normalizeText(text);
  if (!normalized) return false;
  if (/\b(khong|khong co|khong muon|chua|huy|thoi)\b/.test(normalized)) {
    return false;
  }
  return /\b(co|vang|ok|duoc|dong y|muon|khai bao|dung|phai|chinh xac)\b/.test(
    normalized,
  );
}

function farmNameFromReply(text: string): string | null {
  const explicit = profileSlotsFromText(text).displayName;
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim();
  }
  const cleaned = text
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[.!?]+$/g, '')
    .trim();
  if (!cleaned) return null;
  if (/[,;:]/.test(cleaned)) return null;
  const normalized = normalizeText(cleaned);
  if (/\b(o|tai|gan|thuoc)\b/.test(normalized)) return null;
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 8) return null;
  if (/^vuon cua (toi|minh|em|anh|chi|nha toi)\b/.test(normalized)) {
    return null;
  }
  return cleaned;
}

function setProfileDraftField(
  draft: CaptureDraftInput,
  path: string,
  value: unknown,
  source: FieldProvenance['source'],
  status: FieldProvenance['status'],
): void {
  draft.payload[path] = value;
  const existing = draft.fieldProvenance.find((entry) => entry.path === path);
  if (existing) {
    existing.value = value;
    existing.source = source;
    existing.status = status;
  } else {
    draft.fieldProvenance.push({ path, value, source, status });
  }
}

function profileSlotsFromText(text: string): Record<string, unknown> {
  const slots: Record<string, unknown> = {};
  const area = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong|mét vuông)/i.exec(text);
  if (area?.[1]) {
    const value = Number(area[1].replace(',', '.'));
    if (Number.isFinite(value) && value > 0) slots.areaM2 = value;
  }
  const soil =
    /(đất thịt|dat thit|đất sét|dat set|đất cát|dat cat|đất phù sa|dat phu sa|đất bazan|dat bazan|đất mặn|dat man|đất phèn|dat phen)/i.exec(
      text,
    );
  if (soil?.[1]) slots.soilType = soil[1].toLowerCase();
  const water =
    /(giếng khoan|gieng khoan|nước ao|nuoc ao|nước mưa|nuoc mua|nước máy|nuoc may|kênh mương|kenh muong|sông suối|song suoi)/i.exec(
      text,
    );
  if (water?.[1]) slots.waterSource = water[1].toLowerCase();
  const purpose =
    /(trồng rau|trong rau|trồng ăn trái|trong an trai|trồng hoa|trong hoa|nuôi cá|nuoi ca|chăn nuôi|chan nuoi|tự cung tự cấp|tu cung tu cap)/i.exec(
      text,
    );
  if (purpose?.[1]) slots.purpose = purpose[1].toLowerCase();
  const nameMatch =
    /(?:tên\s+(?:hồ\s+sơ\s+)?vườn|đặt\s+tên(?:\s+vườn)?)\s*(?:là|:)?\s*([^,.;\n]+)/i.exec(
      text,
    );
  if (nameMatch?.[1]) {
    const name = nameMatch[1].trim();
    if (name && normalizeText(name).length >= 2) {
      slots.displayName = name;
    }
  }
  return slots;
}

function householdSlotsFromText(text: string): Record<string, unknown> {
  const slots: Record<string, unknown> = {};
  const normalized = normalizeText(text);
  const goals: string[] = [];
  if (/(ban ra thi truong|ban ra cho|thuong mai|ban hang)/.test(normalized)) {
    goals.push('market_sale');
  }
  if (/(tu cung tu cap|gia dinh an|cho gia dinh|tu an)/.test(normalized)) {
    goals.push('family_food');
  }
  if (/(san xuat an toan|vietgap|huu co|an toan thuc pham)/.test(normalized)) {
    goals.push('safe_produce');
  }
  if (/(tiet kiem chi phi|giam chi phi|tiet kiem)/.test(normalized)) {
    goals.push('cost_saving');
  }
  if (goals.length > 0) slots.goals = [...new Set(goals)];
  const groups: string[] = [];
  if (
    /(tre nho|tre em|con nho|co tre)/.test(normalized) &&
    !/(khong co tre|khong tre|chua co tre)/.test(normalized)
  ) {
    groups.push('children');
  }
  if (
    /(nguoi cao tuoi|ong ba|co ong ba)/.test(normalized) &&
    !/(khong co nguoi cao tuoi|khong co ong ba|khong ong ba)/.test(normalized)
  ) {
    groups.push('elderly');
  }
  if (
    /(mang thai|co bau|phu nu mang thai)/.test(normalized) &&
    !/(khong mang thai|khong co bau|chua mang thai)/.test(normalized)
  ) {
    groups.push('pregnant');
  }
  if (groups.length > 0) slots.sensitiveGroups = [...new Set(groups)];
  const nameMatch =
    /(?:sua\s+)?(?:ho\s+ten|ho\s+va\s+ten|ten\s+(?:toi|ho|nguoi dung|ca nhan)|ten)\s*(?:la|thanh|:|=)\s*([^,.;\n]+)/i.exec(
      text,
    );
  if (nameMatch?.[1]) {
    const candidate = nameMatch[1].trim();
    if (
      candidate &&
      normalizeText(candidate).length >= 2 &&
      !/\bv[uư][oơ]n\b/i.test(candidate)
    ) {
      slots.displayName = candidate;
    }
  }
  return slots;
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

function detectInputEventType(normalizedText: string): string {
  return /\b(bon phan|phan bon|bon)\b/.test(normalizedText)
    ? 'fertilizing'
    : 'pesticide_application';
}

function inferOutputTypeFromDomain(
  domain: string | undefined,
): string | undefined {
  if (domain === 'CROP') return 'PRODUCE';
  if (domain === 'AQUA') return 'AQUA';
  return undefined;
}

function inferProductOutputType(
  product: { targetUses: Array<{ outputType: string }> } | null,
): string | undefined {
  if (!product) return undefined;
  const types = [...new Set(product.targetUses.map((use) => use.outputType))];
  return types.length === 1 ? types[0] : undefined;
}

function parseQuantityFromText(normalizedText: string): string | undefined {
  const match = /(\d+(?:[.,]\d+)?)\s*(ml|lit|l|kg|g|gam|muong|nap|binh)\b/.exec(
    normalizedText,
  );
  if (!match?.[1] || !match[2]) return undefined;
  return `${match[1].replace(',', '.')} ${match[2]}`;
}

function parseAppliedAtFromText(
  text: string,
  now: Date,
): { value: string; at: Date; timePrecision: 'EXACT' | 'DAY' } | null {
  const normalized = normalizeText(text);
  let dateStr: string | undefined;
  if (/\bhom qua\b/.test(normalized)) {
    dateStr = toVnDateString(new Date(now.getTime() - DAY_MS));
  } else if (
    /\b(hom nay|toi nay|sang nay|chieu nay|bay gio)\b/.test(normalized)
  ) {
    dateStr = toVnDateString(now);
  } else {
    const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
    if (iso?.[1]) {
      dateStr = iso[1];
    } else {
      const dmy = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
      if (dmy?.[1] && dmy[2]) {
        const day = dmy[1].padStart(2, '0');
        const month = dmy[2].padStart(2, '0');
        let year = dmy[3]
          ? dmy[3].length === 2
            ? `20${dmy[3]}`
            : dmy[3]
          : toVnDateString(now).slice(0, 4);
        const candidate = `${year}-${month}-${day}`;
        const parsed = new Date(`${candidate}T00:00:00+07:00`);
        if (
          !Number.isNaN(parsed.getTime()) &&
          parsed.getTime() > now.getTime() + DAY_MS
        ) {
          year = String(Number(year) - 1);
        }
        dateStr = `${year}-${month}-${day}`;
      }
    }
  }
  if (!dateStr) return null;
  const timeMatch = /\b(\d{1,2})(?::|h|gio)\s*(\d{1,2})?\b/.exec(normalized);
  if (timeMatch?.[1]) {
    const hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
    if (hour <= 23 && minute <= 59) {
      const value = `${dateStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      try {
        const parsed = parseSingleAppliedAt(value);
        return {
          value,
          at: parsed.appliedAt,
          timePrecision: 'EXACT',
        };
      } catch {
        return null;
      }
    }
  }
  try {
    const parsed = parseSingleAppliedAt(dateStr);
    return { value: dateStr, at: parsed.appliedAt, timePrecision: 'DAY' };
  } catch {
    return null;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
