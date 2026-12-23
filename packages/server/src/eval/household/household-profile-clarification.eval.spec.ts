import { describe, expect, it, vi } from 'vitest';
import { uuidv7 } from '../../shared/id/uuid-v7.js';
import {
  businessSnapshot,
  createEvalWorld,
  seedHousehold,
} from '../golden/fixtures.js';
import {
  confirmProposal,
  responseText,
} from './household-profile-eval-support.js';

describe('Household profile conversation evaluation — clarification (P1/P2/P3/P5)', () => {
  it('applies clarification replies via chip value, text and voice with matching provenance', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    await world.memory.prisma.household.update({
      where: { id: seeded.householdId },
      data: { goals: ['market_sale'], sensitiveGroups: ['children'] },
    });
    const chipSession = await world.services.capture.createSession(
      seeded.actor,
      { screen: 'voice' },
    );
    const askSpecies = await world.services.capture.submitTurn(
      seeded.actor,
      chipSession.sessionId,
      {
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        modality: 'TEXT',
      },
    );
    expect(askSpecies.assistantQuestion).toMatch(
      /trồng cây gì hoặc nuôi con gì/i,
    );
    const v1 = askSpecies.draftVersion;
    const speciesChip = await world.services.capture.submitTurn(
      seeded.actor,
      chipSession.sessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'species',
          value: 'option:CROP_CABBAGE_SWEET',
          label: 'Cải ngọt',
        },
      },
    );
    expect(speciesChip.assistantQuestion).toMatch(/bao nhiêu mét vuông/i);
    expect(speciesChip.draftVersion).toBe(v1 + 1);
    const afterSpecies = await world.services.capture.getSession(
      seeded.actor,
      chipSession.sessionId,
    );
    const unitFromChip = afterSpecies.drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    expect(unitFromChip?.payload).toMatchObject({
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
    });
    expect(
      unitFromChip?.fieldProvenance.find(
        (entry) => entry.path === 'speciesLabel',
      ),
    ).toMatchObject({
      source: 'user_chip',
      status: 'confirmed',
      rawValue: 'Cải ngọt',
    });
    const scaleChip = await world.services.capture.submitTurn(
      seeded.actor,
      chipSession.sessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'productionScale',
          value: 'option:~10 m²',
          label: '~10 m²',
        },
      },
    );
    expect(scaleChip.state).toBe('CONFIRMING');
    const afterScale = await world.services.capture.getSession(
      seeded.actor,
      chipSession.sessionId,
    );
    const siteFromChip = afterScale.drafts.find(
      (draft) => draft.entityType === 'SITE',
    );
    expect(siteFromChip?.payload.areaM2).toBe(10);
    expect(
      siteFromChip?.fieldProvenance.find((entry) => entry.path === 'areaM2'),
    ).toMatchObject({
      source: 'user_chip',
      status: 'approx',
      rawValue: '~10 m²',
    });

    const voiceSession = await world.services.capture.createSession(
      seeded.actor,
      { screen: 'voice' },
    );
    const voiceAsk = await world.services.capture.submitTurn(
      seeded.actor,
      voiceSession.sessionId,
      {
        text: 'Khai báo sản xuất: tôi trồng cải ngọt',
        modality: 'VOICE',
      },
    );
    expect(voiceAsk.assistantQuestion).toMatch(/bao nhiêu mét vuông/i);
    const voiceScale = await world.services.capture.submitTurn(
      seeded.actor,
      voiceSession.sessionId,
      {
        transcript: 'khoảng 10 mét vuông',
        modality: 'VOICE',
      },
    );
    expect(voiceScale.state).toBe('CONFIRMING');
    const afterVoice = await world.services.capture.getSession(
      seeded.actor,
      voiceSession.sessionId,
    );
    const siteFromVoice = afterVoice.drafts.find(
      (draft) => draft.entityType === 'SITE',
    );
    expect(siteFromVoice?.payload.areaM2).toBe(10);
    expect(
      siteFromVoice?.fieldProvenance.find((entry) => entry.path === 'areaM2'),
    ).toMatchObject({
      source: 'user_voice',
      status: 'approx',
    });
  });

  it('respects "thôi" (defer) and "hủy" (cancel without writes)', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    const session = await world.services.capture.createSession(seeded.actor, {
      screen: 'voice',
    });
    const asked = await world.services.capture.submitTurn(
      seeded.actor,
      session.sessionId,
      {
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        modality: 'TEXT',
      },
    );
    expect(asked.assistantQuestion).toMatch(/trồng cây gì hoặc nuôi con gì/i);
    const deferred = await world.services.capture.submitTurn(
      seeded.actor,
      session.sessionId,
      { text: 'thôi', modality: 'TEXT' },
    );
    expect(deferred.state).toBe('CLARIFYING');
    const deferredUnit = deferred.drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    expect(
      deferredUnit?.fieldProvenance.some(
        (entry) =>
          entry.path === 'speciesLabel' &&
          entry.source === 'user_skip' &&
          entry.status === 'deferred',
      ),
    ).toBe(true);

    const cancelSession = await world.services.capture.createSession(
      seeded.actor,
      { screen: 'voice' },
    );
    await world.services.capture.submitTurn(
      seeded.actor,
      cancelSession.sessionId,
      {
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        modality: 'TEXT',
      },
    );
    const cancelled = await world.services.capture.submitTurn(
      seeded.actor,
      cancelSession.sessionId,
      { text: 'hủy', modality: 'TEXT' },
    );
    expect(cancelled.state).toBe('DISCARDED');
    expect(
      cancelled.drafts.every((draft) => draft.status === 'DISCARDED'),
    ).toBe(true);
    const counts = await businessSnapshot(world, seeded.householdId);
    expect(counts.counts.farms).toBe(0);
    expect(
      await world.memory.prisma.captureCommit.count({
        where: { sessionId: cancelSession.sessionId },
      }),
    ).toBe(0);
  });

  it('enforces Q_max (update=2, onboarding=3) and stops asking without churn', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    const updateSession = await world.services.capture.createSession(
      seeded.actor,
      { screen: 'voice' },
    );
    const q1 = await world.services.capture.submitTurn(
      seeded.actor,
      updateSession.sessionId,
      { text: 'Tôi muốn sửa thông tin cá nhân', modality: 'TEXT' },
    );
    expect(q1.state).toBe('CLARIFYING');
    expect(q1.assistantQuestion).toMatch(/muốn sửa thông tin nào/i);
    const q2 = await world.services.capture.submitTurn(
      seeded.actor,
      updateSession.sessionId,
      { text: 'ừm', modality: 'TEXT' },
    );
    expect(q2.assistantQuestion).toMatch(/muốn sửa thông tin nào/i);
    const q3 = await world.services.capture.submitTurn(
      seeded.actor,
      updateSession.sessionId,
      { text: 'ừm', modality: 'TEXT' },
    );
    expect(q3.state).toBe('CLARIFYING');
    expect(q3.assistantQuestion).toMatch(/tối đa 2 câu/i);
    expect(q3.assistantQuestion).not.toMatch(/muốn sửa thông tin nào/i);
    const updateTurns = await world.memory.prisma.captureTurn.findMany({
      where: { sessionId: updateSession.sessionId, role: 'ASSISTANT' },
    });
    expect(
      updateTurns.filter((turn) => {
        const meta = turn.extractedSlots as Record<string, unknown> | null;
        return Boolean(meta && typeof meta.slot === 'string');
      }),
    ).toHaveLength(2);

    const onboardingWorld = await createEvalWorld();
    const onboardingSeeded = seedHousehold(onboardingWorld);
    const onboardingSession =
      await onboardingWorld.services.capture.createSession(
        onboardingSeeded.actor,
        { screen: 'voice' },
      );
    let turn = await onboardingWorld.services.capture.submitTurn(
      onboardingSeeded.actor,
      onboardingSession.sessionId,
      {
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        modality: 'TEXT',
      },
    );
    expect(turn.assistantQuestion).toMatch(/trồng cây gì hoặc nuôi con gì/i);
    for (let index = 0; index < 2; index += 1) {
      turn = await onboardingWorld.services.capture.submitTurn(
        onboardingSeeded.actor,
        onboardingSession.sessionId,
        { text: 'ừm', modality: 'TEXT' },
      );
      expect(turn.assistantQuestion).toMatch(/trồng cây gì hoặc nuôi con gì/i);
    }
    const stopped = await onboardingWorld.services.capture.submitTurn(
      onboardingSeeded.actor,
      onboardingSession.sessionId,
      { text: 'ừm', modality: 'TEXT' },
    );
    expect(stopped.state).toBe('CLARIFYING');
    expect(stopped.assistantQuestion).toMatch(/tối đa 3 câu/i);
    const onboardingTurns =
      await onboardingWorld.memory.prisma.captureTurn.findMany({
        where: { sessionId: onboardingSession.sessionId, role: 'ASSISTANT' },
      });
    expect(
      onboardingTurns.filter((item) => {
        const meta = item.extractedSlots as Record<string, unknown> | null;
        return Boolean(meta && typeof meta.slot === 'string');
      }),
    ).toHaveLength(3);
  });

  it('asks at most two use-now context questions then answers without capture or commit', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    const before = await businessSnapshot(world, seeded.householdId);
    const sessionsBefore = world.memory.rows('captureSession').length;

    const first = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Dùng ngay: cây của tôi bị sâu, xử lý thế nào?',
      modality: 'TEXT',
    });
    expect(first.kind).toBe('CLARIFY');
    expect(responseText(first)).toMatch(/trồng cây gì|nuôi con gì/i);
    expect(first.captureSessionId).toBeUndefined();

    const second = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'cải ngọt',
      modality: 'TEXT',
      conversationId: first.conversationId,
    });
    expect(second.kind).toBe('CLARIFY');
    expect(responseText(second)).toMatch(/bao lâu/i);

    const third = await world.services.assistant.sendMessage(seeded.actor, {
      text: '2 tháng',
      modality: 'TEXT',
      conversationId: first.conversationId,
    });
    expect(third.kind).toBe('ANSWER');
    expect(third.answer?.answerKind).toBe('GROUNDED');
    expect(third.answer?.text).toMatch(/sâu tơ|cải ngọt|bắt sâu/i);
    expect(world.memory.rows('captureSession')).toHaveLength(sessionsBefore);
    expect(world.memory.rows('captureCommit')).toHaveLength(0);
    const after = await businessSnapshot(world, seeded.householdId);
    expect(after.counts).toEqual(before.counts);
  });

  it('exposes current household goals/sensitiveGroups/location and never re-asks an existing location', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, {
      provinceCode: '79',
      communeCode: '26743',
    });
    await world.memory.prisma.household.update({
      where: { id: seeded.householdId },
      data: {
        goals: ['family_food', 'safe_produce'],
        sensitiveGroups: ['children', 'elderly'],
      },
    });

    const goals = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Mục tiêu của tôi là gì?',
      modality: 'TEXT',
    });
    expect(goals.kind).toBe('ANSWER');
    expect(goals.answer?.answerKind).toBe('GROUNDED');
    expect(goals.answer?.text).toMatch(/tự cung tự cấp|sản xuất an toàn/i);

    const groups = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Nhà tôi có trẻ nhỏ không?',
      modality: 'TEXT',
    });
    expect(groups.kind).toBe('ANSWER');
    expect(groups.answer?.answerKind).toBe('GROUNDED');
    expect(groups.answer?.text).toMatch(/trẻ nhỏ|người cao tuổi/i);

    const location = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Tôi ở đâu?',
      modality: 'TEXT',
    });
    expect(location.kind).toBe('ANSWER');
    expect(location.answer?.answerKind).toBe('GROUNDED');
    expect(location.answer?.text).toContain('26743');
    expect(location.answer?.text).toContain('79');

    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
      modality: 'TEXT',
    });
    expect(started.kind).toBe('CLARIFY');
    expect(responseText(started)).toMatch(/trồng cây gì hoặc nuôi con gì/i);
    expect(responseText(started)).not.toMatch(/tỉnh\/thành|xã\/phường/i);
  });

  it('does not fabricate missing location/sensitive groups and keeps an open profile draft across household data questions', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, { provinceCode: '', communeCode: '' });
    const generateSpy = vi.spyOn(world.services.advisory, 'generateAnswer');

    const location = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Tôi ở đâu?',
      modality: 'TEXT',
    });
    expect(location.kind).toBe('ANSWER');
    expect(location.answer?.answerKind).toBe('FALLBACK');
    expect(location.answer?.text).toMatch(/chưa có thông tin địa bàn/i);
    expect(location.answer?.citations).toEqual([]);

    const groups = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Nhà tôi có trẻ nhỏ không?',
      modality: 'TEXT',
    });
    expect(groups.kind).toBe('ANSWER');
    expect(groups.answer?.answerKind).toBe('FALLBACK');
    expect(groups.answer?.text).toMatch(
      /chưa có thông tin nhóm người cần chú ý/i,
    );
    expect(groups.answer?.citations).toEqual([]);
    expect(generateSpy).not.toHaveBeenCalled();

    const draftWorld = await createEvalWorld();
    const drafted = seedHousehold(draftWorld, {
      provinceCode: '79',
      communeCode: '26743',
    });
    await draftWorld.memory.prisma.household.update({
      where: { id: drafted.householdId },
      data: { sensitiveGroups: ['children'] },
    });
    const started = await draftWorld.services.assistant.sendMessage(
      drafted.actor,
      {
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        modality: 'TEXT',
      },
    );
    expect(started.kind).toBe('CLARIFY');
    if (!started.captureSessionId) throw new Error('missing capture session');
    const sessionBefore = await draftWorld.services.capture.getSession(
      drafted.actor,
      started.captureSessionId,
    );
    const before = await businessSnapshot(draftWorld, drafted.householdId);
    const draftGenerateSpy = vi.spyOn(
      draftWorld.services.advisory,
      'generateAnswer',
    );

    const answer = await draftWorld.services.assistant.sendMessage(
      drafted.actor,
      {
        text: 'Nhóm cần chú ý của tôi là gì?',
        modality: 'TEXT',
        conversationId: started.conversationId,
        captureSessionId: started.captureSessionId,
      },
    );
    expect(answer.kind).toBe('ANSWER');
    expect(answer.answer?.answerKind).toBe('GROUNDED');
    expect(answer.answer?.text).toMatch(/trẻ nhỏ/i);
    expect(answer.answer?.text).toContain('còn bản nháp hồ sơ chưa lưu');
    expect(answer.answer?.citations).toEqual([
      expect.objectContaining({ source: 'household_profile' }),
    ]);
    expect(draftGenerateSpy).not.toHaveBeenCalled();

    const sessionAfter = await draftWorld.services.capture.getSession(
      drafted.actor,
      started.captureSessionId,
    );
    expect(sessionAfter.state).toBe(sessionBefore.state);
    expect(sessionAfter.draftVersion).toBe(sessionBefore.draftVersion);
    expect(sessionAfter.drafts).toEqual(sessionBefore.drafts);
    expect(await businessSnapshot(draftWorld, drafted.householdId)).toEqual(
      before,
    );
    expect(draftWorld.memory.rows('captureCommit')).toHaveLength(0);
  });

  it('reuses one session, replays clientMessageId, keeps zero auto-commits and isolates households', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, {
      provinceCode: '79',
      communeCode: '26743',
    });
    const other = seedHousehold(world, {
      provinceCode: '01',
      communeCode: '00004',
    });

    const first = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
      modality: 'TEXT',
    });
    expect(first.kind).toBe('CLARIFY');
    if (!first.captureSessionId) throw new Error('missing capture session');
    const sessionId = first.captureSessionId;
    const before = await businessSnapshot(world, seeded.householdId);

    const second = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Cải ngọt',
      modality: 'TEXT',
      conversationId: first.conversationId,
      captureSessionId: sessionId,
      clientMessageId: 'household-msg-1',
    });
    expect(second.kind).toBe('CLARIFY');
    expect(second.captureSessionId).toBe(sessionId);

    const replay = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Cải ngọt',
      modality: 'TEXT',
      conversationId: first.conversationId,
      captureSessionId: sessionId,
      clientMessageId: 'household-msg-1',
    });
    expect(replay.messageId).toBe(second.messageId);
    expect(replay.captureSessionId).toBe(sessionId);
    expect(replay.draftVersion).toBe(second.draftVersion);
    expect(world.memory.rows('captureSession')).toHaveLength(1);
    expect(world.memory.rows('captureCommit')).toHaveLength(0);
    const after = await businessSnapshot(world, seeded.householdId);
    expect(after.counts).toEqual(before.counts);

    await expect(
      world.services.assistant.sendMessage(other.actor, {
        conversationId: first.conversationId,
        text: 'Xin chào',
      }),
    ).rejects.toMatchObject({ code: 'CONVERSATION_NOT_FOUND' });
    await expect(
      world.services.assistant.sendMessage(other.actor, {
        captureSessionId: sessionId,
        text: 'Xin chào',
      }),
    ).rejects.toMatchObject({ code: 'CAPTURE_SESSION_NOT_FOUND' });
    await expect(
      world.services.capture.getSession(other.actor, sessionId),
    ).rejects.toMatchObject({ code: 'CAPTURE_SESSION_NOT_FOUND' });
    await expect(
      world.services.capture.confirm(other.actor, sessionId, {
        draftVersion: second.draftVersion ?? 0,
        idempotencyKey: 'other-household-key',
      }),
    ).rejects.toMatchObject({ code: 'CAPTURE_SESSION_NOT_FOUND' });
  });

  it('answers "Dùng ngay" without onboarding questions or commits', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
      modality: 'TEXT',
    });
    expect(started.kind).toBe('CLARIFY');
    if (!started.captureSessionId) throw new Error('missing session');
    const before = await world.services.capture.getSession(
      seeded.actor,
      started.captureSessionId,
    );
    const answer = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Dùng ngay: sâu tơ trên cải ngọt xử lý thế nào?',
      modality: 'TEXT',
    });
    expect(answer.kind).toBe('ANSWER');
    expect(answer.answer?.answerKind).toBe('GROUNDED');
    expect(answer.answer?.text).toMatch(/sâu tơ|cải ngọt|bắt sâu/i);
    expect(world.memory.rows('captureSession')).toHaveLength(1);
    const after = await world.services.capture.getSession(
      seeded.actor,
      started.captureSessionId,
    );
    expect(after.draftVersion).toBe(before.draftVersion);
    expect(after.turns).toHaveLength(before.turns.length);
    const counts = await businessSnapshot(world, seeded.householdId);
    expect(counts.counts.farms).toBe(0);
  });

  it('asks at most two "Dùng ngay" context questions, then answers without creating a capture draft or writes', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    const before = await businessSnapshot(world, seeded.householdId);
    const first = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Dùng ngay: cây của tôi bị sâu, xử lý thế nào?',
      modality: 'TEXT',
    });
    expect(first.kind).toBe('CLARIFY');
    expect(responseText(first)).toMatch(/trồng cây gì/i);
    expect(first.captureSessionId).toBeUndefined();

    const second = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'cải ngọt',
      modality: 'TEXT',
      conversationId: first.conversationId,
    });
    expect(second.kind).toBe('CLARIFY');
    expect(responseText(second)).toMatch(/bao lâu/i);
    expect(second.captureSessionId).toBeUndefined();

    const advise = vi.spyOn(world.services.advisory, 'generateAnswer');
    const third = await world.services.assistant.sendMessage(seeded.actor, {
      text: '2 tháng',
      modality: 'TEXT',
      conversationId: first.conversationId,
    });
    expect(third.kind).toBe('ANSWER');
    expect(third.answer?.answerKind).toBe('GROUNDED');
    // Both replies reach the advisor together with the first question.
    expect(advise).toHaveBeenCalledTimes(1);
    const question = advise.mock.calls[0]?.[1].question;
    expect(question).toContain('cây của tôi bị sâu');
    expect(question).toContain('cải ngọt; 2 tháng');
    expect(third.captureSessionId).toBeUndefined();
    expect(world.memory.rows('captureSession')).toHaveLength(0);
    const after = await businessSnapshot(world, seeded.householdId);
    expect(after).toEqual(before);
  });

  it('selects an update field from householdProfileUpdate chip and Assistant choice without re-asking', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, { displayName: 'Hộ cũ' });
    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Tôi muốn sửa thông tin cá nhân',
      modality: 'TEXT',
    });
    expect(started.kind).toBe('CLARIFY');
    expect(responseText(started)).toMatch(/muốn sửa thông tin nào/i);
    if (!started.captureSessionId) throw new Error('missing session');

    const selected = await world.services.capture.submitTurn(
      seeded.actor,
      started.captureSessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'householdProfileUpdate',
          value: 'displayName',
          label: 'Họ tên',
        },
      },
    );
    expect(selected.state).toBe('CLARIFYING');
    expect(selected.assistantQuestion).toMatch(/tên hiển thị/i);
    expect(selected.assistantQuestion).not.toMatch(/muốn sửa thông tin nào/i);
    expect(selected.draftVersion).toBeGreaterThan(started.draftVersion ?? 0);

    const answered = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Hộ nhà Mận',
      modality: 'TEXT',
      conversationId: started.conversationId,
      captureSessionId: started.captureSessionId,
    });
    expect(answered.kind).toBe('PROPOSAL');
    if (!answered.captureSessionId) throw new Error('missing session');
    const answeredSession = await world.services.capture.getSession(
      seeded.actor,
      answered.captureSessionId,
    );
    expect(
      answeredSession.drafts.find(
        (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
      )?.payload,
    ).toMatchObject({ displayName: 'Hộ nhà Mận' });
    await confirmProposal(world, seeded.actor, answered, `idem-${uuidv7()}`);
    expect(
      await world.memory.prisma.household.findUniqueOrThrow({
        where: { id: seeded.householdId },
      }),
    ).toMatchObject({ displayName: 'Hộ nhà Mận' });

    const choiceWorld = await createEvalWorld();
    const choiceSeeded = seedHousehold(choiceWorld, {
      displayName: 'Hộ chọn',
    });
    const choiceStart = await choiceWorld.services.assistant.sendMessage(
      choiceSeeded.actor,
      { text: 'Tôi muốn sửa thông tin cá nhân', modality: 'TEXT' },
    );
    expect(choiceStart.kind).toBe('CLARIFY');
    if (!choiceStart.captureSessionId) throw new Error('missing session');
    const choiceSelected = await choiceWorld.services.assistant.sendMessage(
      choiceSeeded.actor,
      {
        conversationId: choiceStart.conversationId,
        captureSessionId: choiceStart.captureSessionId,
        choice: { value: 'displayName', label: 'Họ tên' },
      },
    );
    expect(choiceSelected.kind).toBe('CLARIFY');
    expect(responseText(choiceSelected)).toMatch(/tên hiển thị/i);
    expect(responseText(choiceSelected)).not.toMatch(/muốn sửa thông tin nào/i);
    const choiceAnswered = await choiceWorld.services.assistant.sendMessage(
      choiceSeeded.actor,
      {
        text: 'Hộ nhà Chanh',
        modality: 'TEXT',
        conversationId: choiceStart.conversationId,
        captureSessionId: choiceStart.captureSessionId,
      },
    );
    expect(choiceAnswered.kind).toBe('PROPOSAL');
    await confirmProposal(
      choiceWorld,
      choiceSeeded.actor,
      choiceAnswered,
      `idem-${uuidv7()}`,
    );
    expect(
      await choiceWorld.memory.prisma.household.findUniqueOrThrow({
        where: { id: choiceSeeded.householdId },
      }),
    ).toMatchObject({ displayName: 'Hộ nhà Chanh' });

    const staleWorld = await createEvalWorld();
    const staleSeeded = seedHousehold(staleWorld, {
      displayName: 'Hộ mục tiêu',
    });
    const staleStart = await staleWorld.services.assistant.sendMessage(
      staleSeeded.actor,
      { text: 'Tôi muốn sửa thông tin cá nhân', modality: 'TEXT' },
    );
    if (!staleStart.captureSessionId) throw new Error('missing session');
    const goalField = await staleWorld.services.capture.submitTurn(
      staleSeeded.actor,
      staleStart.captureSessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'householdProfileUpdate',
          value: 'goals',
          label: 'Mục tiêu',
        },
      },
    );
    expect(goalField.state).toBe('CLARIFYING');
    expect(goalField.assistantQuestion).toMatch(/mục tiêu/i);
    expect(goalField.options.length).toBeLessThanOrEqual(4);
    const goalValue = await staleWorld.services.capture.submitTurn(
      staleSeeded.actor,
      staleStart.captureSessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'householdProfileUpdate',
          value: 'market_sale',
          label: 'Bán ra thị trường',
        },
      },
    );
    expect(goalValue.state).toBe('CONFIRMING');
    expect(
      goalValue.drafts.find((draft) => draft.entityType === 'HOUSEHOLD_PROFILE')
        ?.payload,
    ).toMatchObject({ goals: ['market_sale'] });
  });

  it('clears a changed field back to the existing household value instead of keeping the old draft value', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    await world.memory.prisma.household.update({
      where: { id: seeded.householdId },
      data: { goals: ['market_sale'], sensitiveGroups: ['children'] },
    });
    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Tôi muốn sửa thông tin cá nhân',
      modality: 'TEXT',
    });
    if (!started.captureSessionId) throw new Error('missing session');
    const changed = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Mục tiêu của tôi là tự cung tự cấp',
      modality: 'TEXT',
      conversationId: started.conversationId,
      captureSessionId: started.captureSessionId,
    });
    expect(changed.kind).toBe('PROPOSAL');
    const changedSession = await world.services.capture.getSession(
      seeded.actor,
      changed.captureSessionId ?? started.captureSessionId,
    );
    expect(
      changedSession.drafts.find(
        (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
      )?.payload,
    ).toMatchObject({ goals: ['family_food'] });

    const reverted = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'À không, bán ra thị trường thôi',
      modality: 'TEXT',
      conversationId: started.conversationId,
      captureSessionId: changed.captureSessionId ?? started.captureSessionId,
    });
    expect(reverted.kind).toBe('CLARIFY');
    const revertedSession = await world.services.capture.getSession(
      seeded.actor,
      started.captureSessionId,
    );
    const revertedDraft = revertedSession.drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(revertedDraft?.payload.goals).toBeUndefined();
    expect(
      revertedDraft?.fieldProvenance.some((entry) => entry.path === 'goals'),
    ).toBe(false);
    expect(revertedDraft?.missingRequired).toContain('householdProfileUpdate');
    expect(await businessSnapshot(world, seeded.householdId)).toMatchObject({
      counts: { farms: 0 },
    });
    await expect(
      world.services.capture.confirm(seeded.actor, started.captureSessionId, {
        draftVersion: revertedSession.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CAPTURE_STATE' });
    expect(
      await world.memory.prisma.household.findUniqueOrThrow({
        where: { id: seeded.householdId },
      }),
    ).toMatchObject({ goals: ['market_sale'] });
  });

  it('updates speciesId on the second unit without renaming the first unit site', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world);
    const session = await world.services.capture.createSession(seeded.actor, {
      screen: 'voice',
    });
    const turn = await world.services.capture.submitTurn(
      seeded.actor,
      session.sessionId,
      {
        text: 'Khai báo sản xuất: tôi trồng cải ngọt 20m2 và nuôi 50 con gà ở Hà Nội, Ba Đình',
        modality: 'TEXT',
      },
    );
    expect(turn.state).toBe('CONFIRMING');
    const units = turn.drafts.filter(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    const sites = turn.drafts.filter((draft) => draft.entityType === 'SITE');
    expect(units).toHaveLength(2);
    expect(sites).toHaveLength(2);
    const chickenUnit = units.find(
      (draft) => draft.payload.speciesLabel === 'Gà',
    );
    const cropUnit = units.find(
      (draft) => draft.payload.speciesLabel === 'Cải ngọt',
    );
    if (!chickenUnit || !cropUnit) throw new Error('missing units');
    const cropRef = cropUnit.payload.siteRef;
    const chickenRef = chickenUnit.payload.siteRef;
    const corrected = await world.services.capture.correctField(
      seeded.actor,
      session.sessionId,
      {
        draftId: chickenUnit.draftId,
        path: 'speciesId',
        value: 'LIVESTOCK_DUCK',
        source: 'user_text',
      },
    );
    const correctedUnits = corrected.drafts.filter(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    );
    const correctedSites = corrected.drafts.filter(
      (draft) => draft.entityType === 'SITE',
    );
    expect(
      correctedUnits.find((draft) => draft.payload.siteRef === cropRef)
        ?.payload,
    ).toMatchObject({
      speciesId: 'CROP_CABBAGE_SWEET',
      speciesLabel: 'Cải ngọt',
    });
    expect(
      correctedUnits.find((draft) => draft.payload.siteRef === chickenRef)
        ?.payload,
    ).toMatchObject({
      speciesId: 'LIVESTOCK_DUCK',
      speciesLabel: 'Vịt',
    });
    expect(
      correctedSites.find((draft) => draft.payload.localRef === cropRef)
        ?.payload,
    ).toMatchObject({ name: 'Luống Cải ngọt' });
    expect(
      correctedSites.find((draft) => draft.payload.localRef === chickenRef)
        ?.payload,
    ).toMatchObject({ name: 'Chuồng Vịt' });
    expect(
      await world.memory.prisma.entityDraft.count({
        where: { sessionId: session.sessionId },
      }),
    ).toBe(turn.drafts.length);
  });

  it('persists missingRequired consistently when an edited field equals the existing value', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, { displayName: 'Hộ cũ' });
    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Tôi muốn sửa thông tin cá nhân',
      modality: 'TEXT',
    });
    if (!started.captureSessionId) throw new Error('missing session');
    const session = await world.services.capture.getSession(
      seeded.actor,
      started.captureSessionId,
    );
    const draft = session.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!draft) throw new Error('missing household draft');
    const response = await world.services.capture.correctField(
      seeded.actor,
      started.captureSessionId,
      {
        draftId: draft.draftId,
        path: 'displayName',
        value: 'Hộ cũ',
        source: 'user_text',
      },
    );
    expect(response.state).toBe('CLARIFYING');
    expect(response.assistantQuestion).toMatch(/muốn sửa thông tin nào/i);
    const householdDraft = response.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(householdDraft?.payload.displayName).toBeUndefined();
    expect(householdDraft?.missingRequired).toContain('householdProfileUpdate');
    expect(householdDraft?.fieldProvenance).toEqual([]);
  });

  it('keeps a commune entered before its province when the new pair is valid', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, {
      provinceCode: '79',
      communeCode: '26743',
    });
    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Tôi muốn sửa thông tin cá nhân',
      modality: 'TEXT',
    });
    if (!started.captureSessionId) throw new Error('missing session');
    const session = await world.services.capture.getSession(
      seeded.actor,
      started.captureSessionId,
    );
    const draft = session.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!draft) throw new Error('missing household draft');
    const communeFirst = await world.services.capture.correctField(
      seeded.actor,
      started.captureSessionId,
      {
        draftId: draft.draftId,
        path: 'communeCode',
        value: '00008',
        source: 'user_text',
      },
    );
    expect(communeFirst.state).toBe('CLARIFYING');
    expect(
      communeFirst.drafts.find(
        (item) => item.entityType === 'HOUSEHOLD_PROFILE',
      )?.missingRequired,
    ).toContain('householdLocation');
    const communeDraft = communeFirst.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!communeDraft) throw new Error('missing commune draft');
    const provinceThen = await world.services.capture.correctField(
      seeded.actor,
      started.captureSessionId,
      {
        draftId: communeDraft.draftId,
        path: 'provinceCode',
        value: '01',
        source: 'user_text',
      },
    );
    expect(provinceThen.state).toBe('CONFIRMING');
    const householdDraft = provinceThen.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(householdDraft?.payload).toMatchObject({
      provinceCode: '01',
      communeCode: '00008',
    });
    expect(householdDraft?.missingRequired).toEqual([]);
    const commit = await world.services.capture.confirm(
      seeded.actor,
      started.captureSessionId,
      {
        draftVersion: provinceThen.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      },
    );
    expect(commit.status).toBe('COMMITTED');
    expect(
      await world.memory.prisma.household.findUniqueOrThrow({
        where: { id: seeded.householdId },
      }),
    ).toMatchObject({ provinceCode: '01', communeCode: '00008' });
  });

  it('defers a partial location without half-saving and filters location chips by province', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, {
      provinceCode: '01',
      communeCode: '00008',
    });
    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Tôi muốn sửa thông tin cá nhân',
      modality: 'TEXT',
    });
    if (!started.captureSessionId) throw new Error('missing session');
    const session = await world.services.capture.getSession(
      seeded.actor,
      started.captureSessionId,
    );
    const draft = session.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!draft) throw new Error('missing household draft');
    const partial = await world.services.capture.correctField(
      seeded.actor,
      started.captureSessionId,
      {
        draftId: draft.draftId,
        path: 'provinceCode',
        value: '79',
        source: 'user_text',
      },
    );
    expect(partial.state).toBe('CLARIFYING');
    expect(partial.options.length).toBeLessThanOrEqual(4);
    expect(partial.options.length).toBeGreaterThan(0);
    for (const option of partial.options) {
      expect(option.value).toMatch(/^79\|/);
    }
    const deferred = await world.services.capture.submitTurn(
      seeded.actor,
      started.captureSessionId,
      { text: 'Để sau', modality: 'TEXT' },
    );
    expect(deferred.state).toBe('CLARIFYING');
    expect(deferred.assistantQuestion).toMatch(/để lại sau/i);
    const deferredDraft = deferred.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(deferredDraft?.missingRequired).toContain('householdLocation');
    expect(
      deferredDraft?.fieldProvenance.some(
        (entry) =>
          entry.path === 'householdLocation' &&
          entry.source === 'user_skip' &&
          entry.status === 'deferred',
      ),
    ).toBe(true);
    await expect(
      world.services.capture.confirm(seeded.actor, started.captureSessionId, {
        draftVersion: deferred.draftVersion,
        idempotencyKey: `idem-${uuidv7()}`,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CAPTURE_STATE' });

    const deferredDraftForEdit = deferred.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    if (!deferredDraftForEdit) throw new Error('missing deferred draft');
    const completed = await world.services.capture.correctField(
      seeded.actor,
      started.captureSessionId,
      {
        draftId: deferredDraftForEdit.draftId,
        path: 'communeCode',
        value: '26743',
        source: 'user_text',
      },
    );
    expect(completed.state).toBe('CONFIRMING');
    const completedDraft = completed.drafts.find(
      (item) => item.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(
      completedDraft?.fieldProvenance.some(
        (entry) => entry.path === 'householdLocation',
      ),
    ).toBe(false);
    expect(completedDraft?.payload).toMatchObject({
      provinceCode: '79',
      communeCode: '26743',
    });

    const emptyWorld = await createEvalWorld();
    const emptySeeded = seedHousehold(emptyWorld, {
      provinceCode: '',
      communeCode: '',
    });
    const emptyStart = await emptyWorld.services.assistant.sendMessage(
      emptySeeded.actor,
      {
        text: 'Khai báo sản xuất: tôi muốn bắt đầu trồng rau',
        modality: 'TEXT',
      },
    );
    expect(emptyStart.kind).toBe('CLARIFY');
    expect(responseText(emptyStart)).toMatch(/tỉnh\/thành/i);
    expect(emptyStart.clarification?.options).toEqual([]);
  });

  it('asks optional household slots after scale in order with bounded chips and Q_max', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, { displayName: 'Hộ tùy chọn' });
    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Khai báo sản xuất: tôi trồng cải ngọt',
      modality: 'TEXT',
    });
    expect(started.kind).toBe('CLARIFY');
    expect(responseText(started)).toMatch(/bao nhiêu mét vuông/i);
    if (!started.captureSessionId) throw new Error('missing session');
    const scaled = await world.services.assistant.sendMessage(seeded.actor, {
      text: '20 m2',
      modality: 'TEXT',
      conversationId: started.conversationId,
      captureSessionId: started.captureSessionId,
    });
    expect(scaled.kind).toBe('CLARIFY');
    expect(responseText(scaled)).toMatch(/mục tiêu/i);
    expect(scaled.clarification?.options.length ?? 0).toBeLessThanOrEqual(4);
    const goals = await world.services.capture.submitTurn(
      seeded.actor,
      started.captureSessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'goals',
          value: 'market_sale',
          label: 'Bán ra thị trường',
        },
      },
    );
    expect(goals.state).toBe('CLARIFYING');
    expect(goals.assistantQuestion).toMatch(/cần chú ý/i);
    expect(goals.options.length).toBeGreaterThan(0);
    expect(goals.options.length).toBeLessThanOrEqual(4);
    const groups = await world.services.capture.submitTurn(
      seeded.actor,
      started.captureSessionId,
      {
        modality: 'CHIP',
        chip: {
          slot: 'sensitiveGroups',
          value: 'children',
          label: 'Trẻ nhỏ',
        },
      },
    );
    expect(groups.state).toBe('CONFIRMING');
    const finalDraft = groups.drafts.find(
      (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
    );
    expect(finalDraft?.payload).toMatchObject({
      goals: ['market_sale'],
      sensitiveGroups: ['children'],
    });
  });
  it('redacts PII in audit logs and CaptureTurn while recording actor and version audit on household commit', async () => {
    const world = await createEvalWorld();
    const seeded = seedHousehold(world, {
      displayName: 'Hộ nhà Bình',
      provinceCode: '79',
      communeCode: '26743',
    });

    const piiQuestion =
      'Tôi là Nguyễn Thị Lan, số 0912345678, ở Số 12 ngõ 34 đường Nguyễn Trãi, quận Thanh Xuân. Nhà có trẻ nhỏ, cải ngọt bị sâu tơ xử lý thế nào?';
    const asked = await world.services.advisory.ask(seeded.actor, {
      question: piiQuestion,
    });
    expect(asked.answerId).toBeTruthy();
    const answerLogs = await world.memory.prisma.aiAnswerLog.findMany({
      where: { conversationId: asked.conversationId },
    });
    expect(answerLogs).toHaveLength(1);
    const answerLog = answerLogs[0];
    expect(answerLog?.accountId).toBe(seeded.accountId);
    expect(answerLog?.policyVersion).toBe('advisory.policy.v1');
    expect(answerLog?.question).not.toContain('Nguyễn Thị Lan');
    expect(answerLog?.question).not.toContain('0912345678');
    expect(answerLog?.question).not.toContain('Nguyễn Trãi');
    expect(answerLog?.question).not.toContain('trẻ nhỏ');
    expect(answerLog?.question).toContain('[phone]');
    expect(answerLog?.question).toContain('[address]');
    expect(answerLog?.question).toContain('[sensitive_group]');
    const conversation =
      await world.memory.prisma.conversation.findUniqueOrThrow({
        where: { id: asked.conversationId },
      });
    expect(conversation.accountId).toBe(seeded.accountId);

    const captureSession = await world.services.capture.createSession(
      seeded.actor,
      { screen: 'voice' },
    );
    const captured = await world.services.capture.submitTurn(
      seeded.actor,
      captureSession.sessionId,
      {
        transcript:
          'Tôi là Nguyễn Thị Lan, số 0912345678, ở Số 12 ngõ 34 đường Nguyễn Trãi. Khai báo sản xuất: tôi trồng cải ngọt',
        modality: 'VOICE',
      },
    );
    const turns = await world.memory.prisma.captureTurn.findMany({
      where: { sessionId: captureSession.sessionId, role: 'USER' },
    });
    expect(turns).toHaveLength(1);
    expect(turns[0]?.transcript).not.toContain('Nguyễn Thị Lan');
    expect(turns[0]?.transcript).not.toContain('0912345678');
    expect(turns[0]?.transcript).not.toContain('Nguyễn Trãi');
    expect(turns[0]?.transcript).toContain('[name]');
    expect(turns[0]?.transcript).toContain('[phone]');
    expect(turns[0]?.transcript).toContain('[address]');
    expect(turns[0]?.normalizedText).not.toContain('0912345678');
    const drafts = await world.memory.prisma.entityDraft.findMany({
      where: { sessionId: captureSession.sessionId },
    });
    expect(drafts.length).toBeGreaterThan(0);
    expect(
      drafts.every((draft) => draft.householdId === seeded.householdId),
    ).toBe(true);
    expect(drafts.every((draft) => draft.accountId === seeded.accountId)).toBe(
      true,
    );
    expect(captured.drafts.length).toBeGreaterThan(0);

    const started = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình, diện tích 20 m2',
      modality: 'TEXT',
    });
    expect(started.kind).toBe('PROPOSAL');
    const key = `idem-${uuidv7()}`;
    const commit = await confirmProposal(world, seeded.actor, started, key);
    expect(commit.accountId).toBe(seeded.accountId);
    expect(commit.policyVersion).toBe('assistant.mvp1.1');
    expect(commit.promptVersion).toBe('assistant-capture.v1');
    expect(commit.kbVersion).toBe('none');
    const storedCommit =
      await world.memory.prisma.captureCommit.findUniqueOrThrow({
        where: { id: commit.commitId },
      });
    expect(storedCommit).toMatchObject({
      householdId: seeded.householdId,
      accountId: seeded.accountId,
      policyVersion: 'assistant.mvp1.1',
      promptVersion: 'assistant-capture.v1',
      kbVersion: 'none',
    });

    const updated = await world.services.assistant.sendMessage(seeded.actor, {
      text: 'Nhà tôi có trẻ nhỏ, muốn bán ra thị trường',
      modality: 'TEXT',
    });
    if (!updated.captureSessionId) {
      throw new Error('missing capture session');
    }
    const assistantTurns = await world.memory.prisma.captureTurn.findMany({
      where: { sessionId: updated.captureSessionId, role: 'ASSISTANT' },
    });
    expect(assistantTurns.length).toBeGreaterThan(0);
    expect(
      assistantTurns.some((turn) =>
        (turn.assistantQuestion ?? '').includes('[sensitive_group]'),
      ),
    ).toBe(true);
    for (const turn of assistantTurns) {
      expect(turn.assistantQuestion ?? '').not.toContain('trẻ nhỏ');
      expect(turn.assistantQuestion ?? '').not.toContain('Nguyễn Thị Lan');
    }
  });

  it('rejects cross-household conversation, answer, session, draft and commit with 404', async () => {
    const world = await createEvalWorld();
    const owner = seedHousehold(world, { displayName: 'Hộ A' });
    const other = seedHousehold(world, { displayName: 'Hộ B' });

    const asked = await world.services.advisory.ask(owner.actor, {
      question: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });
    const started = await world.services.assistant.sendMessage(owner.actor, {
      text: 'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình, diện tích 20 m2',
      modality: 'TEXT',
    });
    if (!started.captureSessionId) throw new Error('missing capture session');
    const ownerSession = await world.services.capture.getSession(
      owner.actor,
      started.captureSessionId,
    );
    const ownerDraft = ownerSession.drafts[0];
    if (!ownerDraft) throw new Error('missing draft');
    const commitKey = `idem-${uuidv7()}`;
    await confirmProposal(world, owner.actor, started, commitKey);
    const otherProposal = await world.services.assistant.sendMessage(
      other.actor,
      {
        text: 'Khai báo sản xuất: tôi trồng cải ngọt',
        modality: 'TEXT',
      },
    );
    if (!otherProposal.captureSessionId) {
      throw new Error('missing other capture session');
    }

    await expect(
      world.services.advisory.getConversation(
        other.actor.householdId,
        asked.conversationId,
      ),
    ).rejects.toMatchObject({
      code: 'CONVERSATION_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(
      world.services.advisory.ask(other.actor, {
        question: 'Xin chào',
        conversationId: asked.conversationId,
      }),
    ).rejects.toMatchObject({
      code: 'CONVERSATION_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(
      world.services.assistant.sendMessage(other.actor, {
        text: 'Xin chào',
        conversationId: asked.conversationId,
      }),
    ).rejects.toMatchObject({
      code: 'CONVERSATION_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(
      world.services.advisory.feedback(other.actor, asked.answerId, {
        rating: 'USEFUL',
      }),
    ).rejects.toMatchObject({ code: 'ANSWER_NOT_FOUND', httpStatus: 404 });

    await expect(
      world.services.capture.getSession(other.actor, started.captureSessionId),
    ).rejects.toMatchObject({
      code: 'CAPTURE_SESSION_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(
      world.services.capture.correctField(
        other.actor,
        started.captureSessionId,
        {
          draftId: ownerDraft.draftId,
          path: 'displayName',
          value: 'X',
          source: 'user_text',
        },
      ),
    ).rejects.toMatchObject({
      code: 'CAPTURE_SESSION_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(
      world.services.capture.correctField(
        other.actor,
        otherProposal.captureSessionId,
        {
          draftId: ownerDraft.draftId,
          path: 'displayName',
          value: 'X',
          source: 'user_text',
        },
      ),
    ).rejects.toMatchObject({ code: 'DRAFT_NOT_FOUND', httpStatus: 404 });
    await expect(
      world.services.capture.confirm(other.actor, started.captureSessionId, {
        draftVersion: 1,
        idempotencyKey: `foreign-${uuidv7()}`,
      }),
    ).rejects.toMatchObject({
      code: 'CAPTURE_SESSION_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(
      world.services.capture.confirm(
        other.actor,
        otherProposal.captureSessionId,
        {
          draftVersion: otherProposal.draftVersion ?? 1,
          idempotencyKey: commitKey,
        },
      ),
    ).rejects.toMatchObject({
      code: 'CAPTURE_SESSION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});
