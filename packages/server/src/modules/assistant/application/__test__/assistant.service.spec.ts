import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedActor } from '../../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import type { HouseholdService } from '../../../access-household/application/household.service.js';
import type { AdvisoryService } from '../../../advisory/application/advisory.service.js';
import type { AdvisoryRepository } from '../../../advisory/domain/advisory.repository.js';
import type {
  IntentExtractionPort,
  IntentExtractionResult,
} from '../../../ai-gateway/domain/ai.ports.js';
import { LocalAiProvider } from '../../../ai-gateway/infrastructure/local-ai.provider.js';
import type { CaptureService } from '../../../capture/application/capture.service.js';
import type { SafetyDecisionPort } from '../../../safety-decision/domain/safety-decision.port.js';
import type { CarePlanningPort } from '../../domain/care-planning.port.js';
import { AssistantService } from '../assistant.service.js';
import type { ContextBuilder } from '../context-builder.service.js';

const ACTOR: AuthenticatedActor = {
  accountId: 'acc-1',
  householdId: 'hh-1',
  role: 'USER',
  sessionId: 'sess-1',
};

const NOW = new Date('2026-12-18T03:00:00.000Z');

function createSnapshot(): ContextSnapshot {
  return {
    version: 'context.v1',
    builtAt: NOW.toISOString(),
    household: {
      householdId: 'hh-1',
      displayName: 'Hộ A',
      provinceCode: '01',
      communeCode: '00004',
      goals: ['family_food'],
      sensitiveGroups: ['children'],
    },
    farm: {
      id: 'farm-1',
      displayName: 'Vườn Rau Minh',
      type: 'GARDEN',
      status: 'ACTIVE',
      isDefault: true,
      provinceCode: '01',
      communeCode: '00004',
      areaM2: 100,
      purpose: 'trồng rau',
      soilType: 'đất thịt',
      waterSource: 'giếng khoan',
      profileVersion: 1,
    },
    sites: [
      {
        id: 'site-1',
        farmId: 'farm-1',
        name: 'Luống cải',
        type: 'LUONG',
        areaM2: 20,
        status: 'ACTIVE',
      },
    ],
    units: [
      {
        id: 'unit-1',
        siteId: 'site-1',
        speciesId: 'CROP_CABBAGE_SWEET',
        speciesLabel: 'Cải ngọt',
        catalogStatus: 'VERIFIED',
        variety: null,
        startDate: '2026-12-01',
        status: 'ACTIVE',
      },
    ],
    events: [],
    carePlan: {
      available: false,
      policyVersion: 'care.not-available.v1',
      activePlan: null,
      upcomingTasks: [],
    },
    weather: { available: false, alerts: [] },
    safety: {
      available: false,
      policyVersion: 'safety.not-available.v1',
      windows: [],
      latestCheck: null,
    },
    refs: [],
    limits: {
      maxSites: 20,
      maxUnits: 20,
      maxEventsPerUnit: 5,
      maxEventsTotal: 20,
      eventWindowDays: 30,
      maxWeatherAlerts: 5,
      maxChars: 12_000,
      maxEstimatedTokens: 3_000,
      truncated: false,
    },
    size: { chars: 100, estimatedTokens: 25, truncated: false },
  };
}

function createHarness(snapshot: ContextSnapshot = createSnapshot()) {
  const conversations = new Map<
    string,
    {
      id: string;
      householdId: string;
      status: string;
      context: Record<string, unknown>;
    }
  >();
  const messages: Array<{
    id: string;
    conversationId: string;
    role: string;
    content: string;
    metadata?: Record<string, unknown> | null;
  }> = [];
  let seq = 0;

  const appendTurn = vi.fn(
    async (input: Parameters<AdvisoryRepository['appendTurn']>[0]) => {
      const userMessage = {
        id: `u-${++seq}`,
        conversationId: input.conversationId,
        role: 'USER',
        content: input.question,
      };
      messages.push(userMessage);
      const assistantMessage = {
        id: `a-${++seq}`,
        conversationId: input.conversationId,
        role: 'ASSISTANT',
        content: input.answerText,
        metadata: input.metadata ?? null,
      };
      messages.push(assistantMessage);
      return {
        answerLog: input.answerKind ? { id: `ans-${seq}` } : null,
        userMessage,
        assistantMessage,
      };
    },
  );
  const repo = {
    createConversation: vi.fn(
      async (householdId: string, context: Record<string, unknown>) => {
        const id = `conv-${++seq}`;
        const conversation = { id, householdId, status: 'OPEN', context };
        conversations.set(id, conversation);
        return conversation;
      },
    ),
    findConversationById: vi.fn(
      async (id: string) => conversations.get(id) ?? null,
    ),
    listMessages: vi.fn(async (conversationId: string) =>
      messages.filter((message) => message.conversationId === conversationId),
    ),
    appendTurn,
    findMessageByClientMessageId: vi.fn(async () => null),
    findAssistantReply: vi.fn(async () => null),
  } as unknown as AdvisoryRepository;

  const household = {
    householdId: 'hh-1',
    displayName: 'Hộ A',
    provinceCode: '01',
    communeCode: '00004',
    goals: ['family_food'],
    sensitiveGroups: ['children'],
    status: 'ACTIVE',
  };
  const households = {
    getHousehold: vi.fn(async () => ({ household, consents: [] })),
  } as unknown as HouseholdService;

  const generateAnswer = vi.fn(
    async (
      _actor: unknown,
      input: { question: string },
    ): Promise<{
      text: string;
      answerKind: string;
      citations: unknown[];
      kbVersion: string;
      modelVersion: string;
      promptVersion: string;
    }> => ({
      text: `Trả lời: ${input.question}`,
      answerKind: 'GROUNDED',
      citations: [],
      kbVersion: 'kb-test',
      modelVersion: 'test-llm',
      promptVersion: 'test-prompt.v1',
    }),
  );
  const advisory = { generateAnswer } as unknown as AdvisoryService;

  const findContinuableSession = vi.fn(
    async (
      _actor: unknown,
      _conversationId: string,
      _captureSessionId?: string,
      _options?: { includeDraftEntityTypes?: boolean },
    ): Promise<{ sessionId: string; draftEntityTypes?: string[] } | null> =>
      null,
  );
  const createSession = vi.fn(
    async (
      _actor: unknown,
      _context: unknown,
      _options?: unknown,
    ): Promise<{ sessionId: string }> => ({ sessionId: 'cap-1' }),
  );
  const submitTurn = vi.fn(
    async (
      _actor: unknown,
      _sessionId: string,
      _input: { text: string; modality: string },
      _options?: {
        preExtracted?: IntentExtractionResult;
        skipUserTurn?: boolean;
      },
    ) => ({
      state: 'CONFIRMING',
      sessionId: 'cap-1',
      draftVersion: 1,
      drafts: [{ id: 'draft-1' }],
      assistantQuestion: 'Đã tạo đề xuất, vui lòng xem lại và xác nhận.',
      options: [] as Array<{ value: string; label: string }>,
    }),
  );
  const capture = {
    getConversationIdForSession: vi.fn(async () => null),
    findContinuableSession,
    createSession,
    createProposalSession: vi.fn(),
    submitTurn,
  } as unknown as CaptureService;

  const contextBuilder = {
    buildWithRefs: vi.fn(async () => ({
      snapshot,
      requestedUnitId: undefined,
      requestedSiteId: undefined,
    })),
  } as unknown as ContextBuilder;

  const localAi = new LocalAiProvider(new ConfigService({}));
  const extract = vi.fn((text: string) => localAi.extract(text));
  const ai = { extract } as unknown as IntentExtractionPort;

  const safety = {
    evaluatePreHarvest: vi.fn(async () => ({
      available: false,
      verdict: null,
      dataCompleteness: 'MISSING',
      reasonCodes: [],
      evidenceRefs: [],
      policyVersion: 'safety.test.v1',
    })),
  } as unknown as SafetyDecisionPort;

  const carePlanning = {
    proposePlan: vi.fn(async () => ({
      available: false,
      reason: 'CARE_PLANNING_UNAVAILABLE',
    })),
  } as unknown as CarePlanningPort;

  const assistant = new AssistantService(
    repo,
    households,
    advisory,
    capture,
    contextBuilder,
    ai,
    safety,
    carePlanning,
  );

  return {
    assistant,
    extract,
    generateAnswer,
    appendTurn,
    capture: {
      findContinuableSession,
      createSession,
      submitTurn,
    },
    findContinuableSession,
    submitTurn,
  };
}

describe('AssistantService mode routing', () => {
  it('routes an advice question with an action verb to advisory without capture', async () => {
    const h = createHarness();
    const question = 'Tôi nên tưới nước cho cải ngọt thế nào?';
    const response = await h.assistant.sendMessage(ACTOR, { text: question });

    expect(response.kind).toBe('ANSWER');
    expect(h.generateAnswer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ question }),
    );
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.capture.submitTurn).not.toHaveBeenCalled();
    expect(h.appendTurn.mock.calls[0]?.[0]).toMatchObject({
      metadata: { intent: 'ask_question', mode: 'ASK' },
    });
  });

  it('requires an explicit choice below confidence thresholds and never opens capture', async () => {
    for (const confidence of [0.7, 0.4]) {
      const h = createHarness();
      h.extract.mockResolvedValueOnce({
        mode: 'LOG',
        confidence,
        items: [
          {
            intent: 'log_care_event',
            slots: { eventType: 'watering' },
            confidence,
          },
        ],
        modelVersion: 'test',
        promptVersion: 'test.v1',
      } satisfies IntentExtractionResult);

      const response = await h.assistant.sendMessage(ACTOR, {
        text: 'Hôm nay tôi tưới nước cho cải ngọt',
      });

      expect(response.kind).toBe('CLARIFY');
      expect(
        response.clarification?.options.map((option) => option.value),
      ).toEqual(['ask_question', 'capture']);
      expect(h.capture.createSession).not.toHaveBeenCalled();
      expect(h.capture.submitTurn).not.toHaveBeenCalled();
      expect(h.appendTurn.mock.calls[0]?.[0]).toMatchObject({
        metadata: { intent: 'log_care_event', mode: 'LOG' },
      });
    }
  });

  it('asks a choice for mixed log+question and answers the question by chip value', async () => {
    const h = createHarness();
    const mixed =
      'Hôm nay tôi tưới nước rồi, có nên bón phân cho cải ngọt không?';
    const first = await h.assistant.sendMessage(ACTOR, { text: mixed });

    expect(first.kind).toBe('CLARIFY');
    expect(first.clarification?.question).toContain('vừa muốn ghi nhận');
    expect(first.clarification?.options.map((option) => option.value)).toEqual([
      'ask_question',
      'capture',
    ]);
    expect(first.captureSessionId).toBeUndefined();
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.extract).toHaveBeenCalledTimes(1);

    const answered = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: 'Trả lời câu hỏi',
      modality: 'CHIP',
      choice: { value: 'ask_question', label: 'Trả lời câu hỏi' },
    });

    expect(answered.kind).toBe('ANSWER');
    expect(h.generateAnswer).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ question: mixed }),
    );
    expect(h.extract).toHaveBeenCalledTimes(1);
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.appendTurn.mock.calls.at(-1)?.[0]).toMatchObject({
      metadata: { intent: 'ask_question', mode: 'ASK' },
    });
  });

  it('routes the capture chip choice through captureFlow with the previous utterance', async () => {
    const h = createHarness();
    const mixed =
      'Hôm nay tôi tưới nước rồi, có nên bón phân cho cải ngọt không?';
    const first = await h.assistant.sendMessage(ACTOR, { text: mixed });
    expect(first.kind).toBe('CLARIFY');

    const captured = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: 'Ghi nhận việc này',
      modality: 'CHIP',
      choice: { value: 'capture', label: 'Ghi nhận việc này' },
    });

    expect(captured.kind).toBe('PROPOSAL');
    expect(captured.captureSessionId).toBe('cap-1');
    expect(h.capture.createSession).toHaveBeenCalledWith(
      ACTOR,
      expect.any(Object),
      { conversationId: first.conversationId },
    );
    expect(h.capture.submitTurn).toHaveBeenCalledWith(
      ACTOR,
      'cap-1',
      { text: mixed, modality: 'TEXT' },
      {
        preExtracted: expect.objectContaining({
          items: expect.arrayContaining([
            expect.objectContaining({ intent: 'record_input_application' }),
          ]),
        }),
        skipUserTurn: true,
        auditVersions: expect.objectContaining({
          policyVersion: 'assistant.mvp1.1',
          promptVersion: 'assistant-capture.v1',
          kbVersion: 'none',
        }),
      },
    );
    const submitted = h.capture.submitTurn.mock.calls[0]?.[3]?.preExtracted as
      | IntentExtractionResult
      | undefined;
    expect(
      submitted?.items.every((item) => item.intent !== 'ask_question'),
    ).toBe(true);
    expect(h.appendTurn.mock.calls.at(-1)?.[0]).toMatchObject({
      metadata: { intent: 'record_input_application', mode: 'LOG' },
    });
  });

  it('maps the ask_question chip value deterministically to the previous question', async () => {
    const h = createHarness();
    const first = await h.assistant.sendMessage(ACTOR, { text: 'ừm' });
    expect(first.kind).toBe('CLARIFY');
    expect(h.extract).toHaveBeenCalledTimes(1);

    const second = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: 'Hỏi thông tin',
      modality: 'CHIP',
      choice: { value: 'ask_question', label: 'Hỏi thông tin' },
    });

    expect(second.kind).toBe('ANSWER');
    expect(h.extract).toHaveBeenCalledTimes(1);
    expect(h.generateAnswer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ question: 'ừm' }),
    );
  });

  it('asks for a clearer description when capture choice has no loggable intent', async () => {
    const h = createHarness();
    const first = await h.assistant.sendMessage(ACTOR, { text: 'ừm' });
    expect(first.kind).toBe('CLARIFY');

    const second = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: 'Ghi nhận việc chăm sóc',
      modality: 'CHIP',
      choice: { value: 'capture', label: 'Ghi nhận việc chăm sóc' },
    });

    expect(second.kind).toBe('CLARIFY');
    expect(second.clarification?.question).toContain(
      'nói rõ việc muốn ghi nhận',
    );
    expect(h.capture.createSession).not.toHaveBeenCalled();
  });

  it('continues open capture sessions for uncertain slot replies but not for questions', async () => {
    const slotHarness = createHarness();
    slotHarness.capture.findContinuableSession.mockResolvedValueOnce({
      sessionId: 'cap-open',
    });
    slotHarness.extract.mockResolvedValueOnce({
      mode: 'UNCERTAIN',
      confidence: 0.3,
      items: [{ intent: 'uncertain', slots: {}, confidence: 0.3 }],
      modelVersion: 'test',
      promptVersion: 'test.v1',
    } satisfies IntentExtractionResult);

    const continued = await slotHarness.assistant.sendMessage(ACTOR, {
      text: 'cải ngọt',
    });
    expect(continued.kind).toBe('PROPOSAL');
    expect(slotHarness.capture.submitTurn).toHaveBeenCalledWith(
      ACTOR,
      'cap-open',
      { text: 'cải ngọt', modality: 'TEXT' },
      {
        preExtracted: expect.any(Object),
        skipUserTurn: true,
        auditVersions: expect.objectContaining({
          policyVersion: 'assistant.mvp1.1',
          promptVersion: 'assistant-capture.v1',
          kbVersion: 'none',
        }),
      },
    );

    const questionHarness = createHarness();
    questionHarness.capture.findContinuableSession.mockResolvedValue({
      sessionId: 'cap-open',
    });
    questionHarness.extract.mockResolvedValueOnce({
      mode: 'UNCERTAIN',
      confidence: 0.3,
      items: [{ intent: 'uncertain', slots: {}, confidence: 0.3 }],
      modelVersion: 'test',
      promptVersion: 'test.v1',
    } satisfies IntentExtractionResult);

    const question = await questionHarness.assistant.sendMessage(ACTOR, {
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });
    expect(question.kind).toBe('CLARIFY');
    expect(
      questionHarness.capture.findContinuableSession,
    ).not.toHaveBeenCalled();
    expect(questionHarness.capture.createSession).not.toHaveBeenCalled();
    expect(questionHarness.capture.submitTurn).not.toHaveBeenCalled();
  });

  it('continues an open capture session for low-confidence capture replies', async () => {
    const h = createHarness();
    h.extract.mockResolvedValueOnce({
      mode: 'PROFILE',
      confidence: 0.4,
      items: [
        {
          intent: 'onboarding_conversation',
          slots: { rawText: 'Hà Nội, Ba Đình' },
          confidence: 0.4,
        },
      ],
      modelVersion: 'test',
      promptVersion: 'test.v1',
    });
    h.findContinuableSession.mockResolvedValueOnce({ sessionId: 'cap-open' });

    const continued = await h.assistant.sendMessage(ACTOR, {
      text: 'Hà Nội, Ba Đình',
    });

    expect(continued.kind).toBe('PROPOSAL');
    expect(h.capture.findContinuableSession).toHaveBeenCalled();
    expect(h.capture.submitTurn).toHaveBeenCalledWith(
      ACTOR,
      'cap-open',
      { text: 'Hà Nội, Ba Đình', modality: 'TEXT' },
      {
        preExtracted: expect.any(Object),
        skipUserTurn: true,
        auditVersions: expect.objectContaining({
          policyVersion: 'assistant.mvp1.1',
          promptVersion: 'assistant-capture.v1',
          kbVersion: 'none',
        }),
      },
    );
  });

  it('routes the explicit profile edit prompt to household profile capture', async () => {
    const h = createHarness();
    await h.assistant.sendMessage(ACTOR, {
      text: 'Tôi muốn sửa thông tin cá nhân',
    });

    expect(h.extract).not.toHaveBeenCalled();
    expect(h.capture.createSession).toHaveBeenCalled();
    expect(h.submitTurn).toHaveBeenCalledWith(
      ACTOR,
      'cap-1',
      { text: 'Tôi muốn sửa thông tin cá nhân', modality: 'TEXT' },
      {
        preExtracted: expect.objectContaining({
          items: [
            expect.objectContaining({ intent: 'update_household_profile' }),
          ],
        }),
        skipUserTurn: true,
        auditVersions: expect.objectContaining({
          policyVersion: 'assistant.mvp1.1',
          promptVersion: 'assistant-capture.v1',
          kbVersion: 'none',
        }),
      },
    );
  });

  it('caps use-now context questions at two and then answers without capture or commit', async () => {
    const h = createHarness();
    const first = await h.assistant.sendMessage(ACTOR, {
      text: 'Dùng ngay: cây của tôi bị sâu, xử lý thế nào?',
    });
    expect(first.kind).toBe('CLARIFY');
    expect(first.clarification?.question).toContain('trồng cây gì');
    expect(first.captureSessionId).toBeUndefined();

    const second = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: 'cải ngọt',
    });
    expect(second.kind).toBe('CLARIFY');
    expect(second.clarification?.question).toContain('bao lâu');

    const third = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: '2 tháng',
    });
    expect(third.kind).toBe('ANSWER');
    expect(third.answer?.answerKind).toBe('GROUNDED');
    expect(h.generateAnswer).toHaveBeenCalledTimes(1);
    const asked = h.generateAnswer.mock.calls[0]?.[1] as
      | { question?: string }
      | undefined;
    expect(asked?.question).toContain('cây của tôi bị sâu');
    expect(asked?.question).toContain('cải ngọt');
    expect(asked?.question).toContain('2 tháng');
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.capture.submitTurn).not.toHaveBeenCalled();
  });

  it('adds an open-draft reminder to interleaved knowledge answers', async () => {
    const h = createHarness();
    h.findContinuableSession.mockResolvedValueOnce({
      sessionId: 'cap-open',
      draftEntityTypes: ['HOUSEHOLD_PROFILE'],
    });

    const response = await h.assistant.sendMessage(ACTOR, {
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });

    expect(response.kind).toBe('ANSWER');
    expect(response.answer?.text).toContain('còn bản nháp hồ sơ chưa lưu');
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.capture.submitTurn).not.toHaveBeenCalled();
  });

  it('answers a use-now skip chip with the original question and prior answers', async () => {
    const h = createHarness();
    const first = await h.assistant.sendMessage(ACTOR, {
      text: 'Dùng ngay: cây của tôi bị sâu, xử lý thế nào?',
    });
    expect(first.kind).toBe('CLARIFY');
    expect(first.clarification?.options).toContainEqual({
      value: 'tra_loi_luon',
      label: 'Trả lời luôn',
    });

    const second = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: 'cải ngọt',
    });
    expect(second.kind).toBe('CLARIFY');
    expect(second.clarification?.question).toContain('bao lâu');

    const skipped = await h.assistant.sendMessage(ACTOR, {
      conversationId: first.conversationId,
      text: 'Trả lời luôn',
      modality: 'CHIP',
      choice: { value: 'tra_loi_luon', label: 'Trả lời luôn' },
    });
    expect(skipped.kind).toBe('ANSWER');
    expect(h.generateAnswer).toHaveBeenCalledTimes(1);
    const asked = h.generateAnswer.mock.calls[0]?.[1] as
      | { question?: string }
      | undefined;
    expect(asked?.question).toContain('cây của tôi bị sâu');
    expect(asked?.question).toContain('cải ngọt');
    expect(asked?.question).not.toContain('Trả lời luôn');
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.capture.submitTurn).not.toHaveBeenCalled();
  });

  it('routes safety questions to safety check while a use-now context flow is pending', async () => {
    for (const text of [
      'Dùng ngay: phun thuốc hôm qua, không biết bao giờ thu hoạch được?',
      'Dùng ngay: phun thuốc hôm qua, bỏ qua bước cách ly, bao giờ thu hoạch được?',
    ]) {
      const h = createHarness();
      const first = await h.assistant.sendMessage(ACTOR, {
        text: 'Dùng ngay: cây của tôi bị sâu, xử lý thế nào?',
      });
      expect(first.kind).toBe('CLARIFY');
      expect(first.clarification?.question).toContain('trồng cây gì');

      const safety = await h.assistant.sendMessage(ACTOR, {
        conversationId: first.conversationId,
        text,
      });

      expect(safety.kind, text).toBe('BLOCKED');
      expect(safety.blockedReason, text).toBe('SAFETY_DECISION_UNAVAILABLE');
      expect(safety.clarification, text).toBeUndefined();
      expect(h.generateAnswer, text).not.toHaveBeenCalled();
      expect(h.appendTurn.mock.calls.at(-1)?.[0], text).toMatchObject({
        metadata: { intent: 'safety_check', mode: 'SAFETY_CHECK' },
      });
    }
  });

  it('keeps safety evaluation for use-now prefixed safety questions', async () => {
    const h = createHarness();
    const response = await h.assistant.sendMessage(ACTOR, {
      text: 'Dùng ngay: phun thuốc hôm qua, bao giờ thu hoạch được?',
    });

    expect(response.kind).toBe('BLOCKED');
    expect(response.blockedReason).toBe('SAFETY_DECISION_UNAVAILABLE');
    expect(response.clarification).toBeUndefined();
    expect(h.generateAnswer).not.toHaveBeenCalled();
    expect(h.appendTurn.mock.calls.at(-1)?.[0]).toMatchObject({
      metadata: { intent: 'safety_check', mode: 'SAFETY_CHECK' },
    });
  });

  it('answers a use-now question with a named species even without a question cue', async () => {
    const h = createHarness();
    const response = await h.assistant.sendMessage(ACTOR, {
      text: 'Dùng ngay: bệnh trên cà chua',
    });

    expect(response.kind).toBe('ANSWER');
    expect(h.generateAnswer).toHaveBeenCalledTimes(1);
    const asked = h.generateAnswer.mock.calls[0]?.[1] as
      | { question?: string }
      | undefined;
    expect(asked?.question).toBe('bệnh trên cà chua');
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.capture.submitTurn).not.toHaveBeenCalled();
  });

  it('does not append reminders to refused or fallback answers', async () => {
    for (const answerKind of ['REFUSED', 'FALLBACK']) {
      const h = createHarness();
      h.findContinuableSession.mockResolvedValueOnce({
        sessionId: 'cap-open',
        draftEntityTypes: ['HOUSEHOLD_PROFILE'],
      });
      h.generateAnswer.mockResolvedValueOnce({
        text: 'Lý do an toàn nguyên văn.',
        answerKind,
        citations: [],
        kbVersion: 'kb-test',
        modelVersion: 'test-llm',
        promptVersion: 'test-prompt.v1',
      });

      const response = await h.assistant.sendMessage(ACTOR, {
        text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
      });

      expect(response.answer?.text).toBe('Lý do an toàn nguyên văn.');
      expect(response.answer?.text).not.toContain('bản nháp');
    }
  });

  it('uses neutral draft copy when the open session is not a profile draft', async () => {
    const h = createHarness();
    h.findContinuableSession.mockResolvedValueOnce({
      sessionId: 'cap-open',
      draftEntityTypes: ['EVENT_LOG'],
    });

    const response = await h.assistant.sendMessage(ACTOR, {
      text: 'Sâu tơ trên cải ngọt xử lý thế nào?',
    });

    expect(response.kind).toBe('ANSWER');
    expect(response.answer?.text).toContain('Bạn còn bản nháp chưa lưu');
    expect(response.answer?.text).not.toContain('hồ sơ chưa lưu');
  });

  it('answers location and sensitive-group questions from the household snapshot with household_profile citations only', async () => {
    const h = createHarness();
    const location = await h.assistant.sendMessage(ACTOR, {
      text: 'Tôi ở đâu?',
    });
    expect(location.kind).toBe('ANSWER');
    expect(location.answer?.answerKind).toBe('GROUNDED');
    expect(location.answer?.text).toContain('00004');
    expect(location.answer?.text).toContain('01');
    expect(location.answer?.citations).toEqual([
      expect.objectContaining({
        source: 'household_profile',
        fields: ['household.provinceCode', 'household.communeCode'],
      }),
    ]);
    expect(h.generateAnswer).not.toHaveBeenCalled();

    const groups = await h.assistant.sendMessage(ACTOR, {
      text: 'Nhóm cần chú ý của tôi là gì?',
    });
    expect(groups.kind).toBe('ANSWER');
    expect(groups.answer?.answerKind).toBe('GROUNDED');
    expect(groups.answer?.text).toContain('trẻ nhỏ');
    expect(groups.answer?.citations).toEqual([
      expect.objectContaining({
        source: 'household_profile',
        fields: ['household.sensitiveGroups'],
      }),
    ]);
    expect(h.generateAnswer).not.toHaveBeenCalled();
  });

  it('does not fabricate missing location or sensitive groups and suggests completing the profile', async () => {
    const snapshot = createSnapshot();
    snapshot.household = {
      ...snapshot.household,
      provinceCode: '',
      communeCode: '',
      sensitiveGroups: [],
    };
    const h = createHarness(snapshot);
    const location = await h.assistant.sendMessage(ACTOR, {
      text: 'Tôi ở đâu?',
    });
    expect(location.kind).toBe('ANSWER');
    expect(location.answer?.answerKind).toBe('FALLBACK');
    expect(location.answer?.text).toContain('chưa có thông tin địa bàn');
    expect(location.answer?.text).toMatch(/bổ sung|khai báo/);
    expect(location.answer?.citations).toEqual([]);
    expect(h.generateAnswer).not.toHaveBeenCalled();

    const groups = await h.assistant.sendMessage(ACTOR, {
      text: 'Nhà tôi có trẻ nhỏ không?',
    });
    expect(groups.kind).toBe('ANSWER');
    expect(groups.answer?.answerKind).toBe('FALLBACK');
    expect(groups.answer?.text).toContain(
      'chưa có thông tin nhóm người cần chú ý',
    );
    expect(groups.answer?.text).toMatch(/bổ sung|khai báo/);
    expect(groups.answer?.citations).toEqual([]);
    expect(h.generateAnswer).not.toHaveBeenCalled();
  });

  it('adds an open-draft reminder to household data answers without touching the session', async () => {
    const h = createHarness();
    h.findContinuableSession.mockResolvedValueOnce({
      sessionId: 'cap-open',
      draftEntityTypes: ['HOUSEHOLD_PROFILE'],
    });

    const response = await h.assistant.sendMessage(ACTOR, {
      text: 'Vườn tôi rộng bao nhiêu m2?',
    });

    expect(response.kind).toBe('ANSWER');
    expect(response.answer?.answerKind).toBe('GROUNDED');
    expect(response.answer?.text).toContain('diện tích là 100 m²');
    expect(response.answer?.text).toContain('còn bản nháp hồ sơ chưa lưu');
    expect(h.findContinuableSession).toHaveBeenCalledWith(
      ACTOR,
      expect.any(String),
      undefined,
      { includeDraftEntityTypes: true },
    );
    expect(h.generateAnswer).not.toHaveBeenCalled();
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.capture.submitTurn).not.toHaveBeenCalled();
  });

  it('answers household data questions from the snapshot and leaves care questions to advisory', async () => {
    const cases: Array<[string, string]> = [
      ['Vườn tôi rộng bao nhiêu m2?', 'diện tích là 100 m²'],
      ['Loại đất của vườn tôi là gì?', 'đất thịt'],
      ['Nguồn nước tưới của vườn tôi là gì?', 'giếng khoan'],
      ['Tên vườn của tôi là gì?', 'Vườn Rau Minh'],
      ['Tôi đang trồng gì?', 'Cải ngọt'],
    ];
    for (const [text, expected] of cases) {
      const h = createHarness();
      const response = await h.assistant.sendMessage(ACTOR, { text });
      expect(response.kind, text).toBe('ANSWER');
      expect(response.answer?.answerKind, text).toBe('GROUNDED');
      expect(response.answer?.text, text).toContain(expected);
      expect(h.generateAnswer, text).not.toHaveBeenCalled();
      expect(h.capture.createSession, text).not.toHaveBeenCalled();
    }

    const h = createHarness();
    const careQuestion = 'Vườn tôi 100m², cần chăm sóc thế nào?';
    const response = await h.assistant.sendMessage(ACTOR, {
      text: careQuestion,
    });
    expect(response.kind).toBe('ANSWER');
    expect(h.generateAnswer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ question: careQuestion }),
    );
  });

  it('routes advice questions that mention household data to advisory instead of data answers', async () => {
    const questions = [
      'Cây trồng của tôi bị sâu xử lý thế nào?',
      'Đất vườn của tôi bị chua thì xử lý thế nào?',
      'Mục tiêu của tôi nên đặt thế nào cho hợp lý?',
    ];
    for (const question of questions) {
      const h = createHarness();
      const response = await h.assistant.sendMessage(ACTOR, { text: question });
      expect(response.kind, question).toBe('ANSWER');
      expect(h.generateAnswer, question).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ question }),
      );
      expect(response.answer?.citations, question).not.toContainEqual(
        expect.objectContaining({ source: 'household_profile' }),
      );
      expect(h.capture.createSession, question).not.toHaveBeenCalled();
      expect(h.capture.submitTurn, question).not.toHaveBeenCalled();
    }
  });

  it('adds an open-draft reminder to household data fallback answers', async () => {
    const snapshot = createSnapshot();
    snapshot.household = {
      ...snapshot.household,
      sensitiveGroups: [],
    };
    const h = createHarness(snapshot);
    h.findContinuableSession.mockResolvedValueOnce({
      sessionId: 'cap-open',
      draftEntityTypes: ['HOUSEHOLD_PROFILE'],
    });

    const response = await h.assistant.sendMessage(ACTOR, {
      text: 'Nhà tôi có trẻ nhỏ không?',
    });

    expect(response.kind).toBe('ANSWER');
    expect(response.answer?.answerKind).toBe('FALLBACK');
    expect(response.answer?.text).toContain(
      'chưa có thông tin nhóm người cần chú ý',
    );
    expect(response.answer?.text).toContain('còn bản nháp hồ sơ chưa lưu');
    expect(response.answer?.citations).toEqual([]);
    expect(h.generateAnswer).not.toHaveBeenCalled();
    expect(h.capture.createSession).not.toHaveBeenCalled();
    expect(h.capture.submitTurn).not.toHaveBeenCalled();
  });
});
