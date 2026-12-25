import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ToolPlannerPort } from '../../../../platform/ai-gateway/domain/ai.ports.js';
import { PrismaService } from '../../../../shared/database/prisma.service.js';
import {
  DomainError,
  serviceUnavailable,
} from '../../../../shared/errors/domain-error.js';
import { uuidv7 } from '../../../../shared/id/uuid-v7.js';
import {
  addDaysToDateString,
  toVietnamDateString,
} from '../../../../shared/time/vietnam-time.js';
import {
  assistantDatabase,
  createHarness,
  describeDb,
} from './assistant-integration-harness.js';

describeDb('trả lời và sửa bản nháp đang mở', () => {
  const db = assistantDatabase();
  const { seedHousehold, seedGarden } = db;
  let prisma: PrismaService;

  beforeAll(() => {
    prisma = db.prisma;
  });

  type Call = { name: string; arguments: Record<string, unknown> };
  const change = (...changes: Array<Record<string, unknown>>): Call => ({
    name: 'update_draft',
    arguments: { heard: '', corrections: [], changes },
  });
  const call = (
    name: string,
    heard: string,
    args: Record<string, unknown> = {},
  ): Call => ({ name, arguments: { heard, corrections: [], ...args } });
  const vnDay = (offset: number) =>
    addDaysToDateString(toVietnamDateString(), offset);
  const dayOf = (at: unknown) => toVietnamDateString(new Date(String(at)));

  /** One household, three beds, and a planner that answers from a script. */
  async function conversation() {
    const home = await seedHousehold({
      displayName: 'Hộ Nháp',
      goals: ['family_food'],
    });
    const { farmId, unitId } = await seedGarden(home.householdId);
    const beds: Record<string, string> = { 'Cải ngọt': unitId };
    for (const [speciesId, speciesLabel, name] of [
      ['CROP_WATER_SPINACH', 'Rau muống', 'Luống rau muống'],
      ['CROP_CUCUMBER', 'Dưa leo', 'Luống dưa leo'],
    ] as const) {
      const siteId = uuidv7();
      await prisma.site.create({
        data: { id: siteId, farmId, type: 'LUONG', name, areaM2: 12 },
      });
      const id = uuidv7();
      await prisma.productionUnit.create({
        data: {
          id,
          siteId,
          speciesId,
          speciesLabel,
          catalogStatus: 'VERIFIED',
          startDate: new Date('2026-12-01T00:00:00Z'),
          status: 'ACTIVE',
          areaM2: 12,
        },
      });
      beds[speciesLabel] = id;
    }
    const plan = vi.fn();
    const h = createHarness(prisma, { plan } as unknown as ToolPlannerPort);
    let conversationId: string | undefined;
    const send = async (
      body: { text: string } | { choice: { value: string; label: string } },
    ) => {
      const response = await h.assistant.sendMessage(home.actor, {
        ...(conversationId ? { conversationId } : {}),
        ...body,
        modality: 'TEXT',
      });
      conversationId = response.conversationId;
      return response;
    };
    return {
      h,
      plan,
      beds,
      home,
      send: (text: string) => send({ text }),
      press: (label: string, value = label) =>
        send({ choice: { value, label } }),
      /** Without calls the model must not be asked. */
      say: async (text: string, ...calls: Call[]) => {
        plan.mockReset();
        if (calls.length > 0) {
          plan.mockResolvedValueOnce({
            modelVersion: 'plan-model',
            promptVersion: 'plan.v1',
            calls,
          });
        } else {
          plan.mockRejectedValue(new Error('không được gọi LLM'));
        }
        const response = await send({ text });
        expect(plan).toHaveBeenCalledTimes(calls.length > 0 ? 1 : 0);
        return response;
      },
      sayWhenDown: async (text: string) => {
        plan.mockReset();
        plan.mockRejectedValue(
          serviceUnavailable('AI_TIMEOUT', 'planner quá giờ'),
        );
        return send({ text });
      },
      sessions: () =>
        prisma.captureSession.findMany({
          where: { householdId: home.householdId },
        }),
      payloads: async () => {
        const [session] = await prisma.captureSession.findMany({
          where: { householdId: home.householdId },
          orderBy: { createdAt: 'desc' },
          take: 1,
        });
        const drafts = await prisma.entityDraft.findMany({
          where: { sessionId: session?.id ?? '' },
          orderBy: { createdAt: 'asc' },
        });
        return drafts.map((draft) => draft.payload as Record<string, unknown>);
      },
      events: () =>
        prisma.eventLog.count({ where: { householdId: home.householdId } }),
      metadata: async () => {
        const last = await prisma.conversationMessage.findFirst({
          where: { conversationId, role: 'ASSISTANT' },
          orderBy: { createdAt: 'desc' },
        });
        return {
          content: last?.content ?? '',
          ...(last?.metadata as Record<string, unknown>),
        } as Record<string, unknown> & { content: string };
      },
    };
  }
  type Conversation = Awaited<ReturnType<typeof conversation>>;
  const fertilised = (c: Conversation) => {
    const text = 'tôi mới bón phân cho cải ngọt hôm qua';
    return c.say(
      text,
      call('propose_input_application', text, { unit: 'cải ngọt' }),
    );
  };

  it('bón phân: "cái thứ hai", "à năm cân", "lưu đi" ra NPK 5 kg hôm qua', async () => {
    const c = await conversation();
    const before = await c.events();
    const asked = await fertilised(c);
    expect(asked.kind).toBe('CLARIFY');
    expect(asked.clarification?.options[1]?.label).toContain('NPK');
    const picked = await c.say(
      'cái thứ hai',
      change({ field: 'product', action: 'SET', said: 'cái thứ hai' }),
    );
    expect(picked.kind).toBe('PROPOSAL');
    const weighed = await c.say(
      'à năm cân',
      change({ field: 'quantity', action: 'SET', said: 'năm cân' }),
    );
    expect(weighed.kind).toBe('PROPOSAL');
    expect(weighed.answer?.text).toContain('5 kg');
    expect(await c.events()).toBe(before);
    expect((await c.metadata()).plan).toMatchObject({
      calls: [{ tool: 'update_draft', status: 'OK' }],
    });
    expect((await c.say('lưu đi')).answer?.text).toContain('Đã lưu');
    const [event] = await prisma.eventLog.findMany({
      where: {
        householdId: c.home.householdId,
        eventType: { not: 'WATERING' },
      },
    });
    expect(await c.events()).toBe(before + 1);
    expect(event?.unitId).toBe(c.beds['Cải ngọt']);
    expect(event?.eventType).toBe('FERTILIZING');
    expect(dayOf(event?.occurredAt)).toBe(vnDay(-1));
    expect(event?.payload).toMatchObject({
      productText: 'Phân NPK',
      quantity: '5 kg',
    });
    expect(await c.sessions()).toHaveLength(1);
  });

  it('hỏi xen ngang được trả lời, câu còn dở được nhắc và nhận tiếp', async () => {
    const c = await conversation();
    await fertilised(c);
    const before = await c.payloads();
    const weather = await c.say(
      'mai có mưa không nhỉ',
      call('read_weather', 'mai có mưa không nhỉ'),
    );
    expect(weather.kind).toBe('ANSWER');
    expect(weather.answer?.text).toContain('Bạn đã bón loại phân nào?');
    expect(weather.answer?.text.match(/bản nháp/g)).toHaveLength(1);
    expect(await c.payloads()).toEqual(before);
    // The card is not on screen any more, the draft is still being filled.
    const filled = await c.say(
      'phân chuồng ủ rồi ấy',
      change({ field: 'product', action: 'SET', said: 'phân chuồng' }),
    );
    expect(filled.kind).toBe('PROPOSAL');
    expect((await c.payloads())[0]).toMatchObject({
      productText: 'Phân chuồng',
    });
  });

  it.each([
    ['tôi chưa nghĩ ra tên bạn có thể tự đặt cho tôi được không.', true],
    ['Để sau', false],
  ])('%s: tự đặt tên vườn rồi hỏi mục kế tiếp', async (reply, asksModel) => {
    const c = await conversation();
    const { householdId } = c.home;
    await prisma.eventLog.deleteMany({ where: { householdId } });
    await prisma.productionUnit.deleteMany({
      where: { site: { farm: { householdId } } },
    });
    await prisma.site.deleteMany({ where: { farm: { householdId } } });
    await prisma.farm.deleteMany({ where: { householdId } });
    const text = 'tôi muốn tạo hồ sơ vườn';
    const asked = await c.say(text, call('propose_garden_profile', text));
    expect(asked.clarification?.question).toContain('đặt tên hồ sơ vườn');
    const named = await c.say(
      reply,
      ...(asksModel ? [change({ field: 'name', action: 'DEFER' })] : []),
    );
    expect(named.clarification?.question).toMatch(
      /^Mình đặt tên vườn là "Vườn nhà".*\?/,
    );
    expect(named.clarification?.question).not.toContain('đặt tên hồ sơ vườn');
    // Where the garden is was never asked: it follows the household.
    const { provinceCode, communeCode } = c.home;
    expect((await c.payloads())[0]).toMatchObject({
      displayName: 'Vườn nhà',
      provinceCode,
      communeCode,
    });
    const card = await c.say('xem lại');
    expect(card.kind).toBe('PROPOSAL');
    expect(card.answer?.text).toContain('Địa chỉ vườn mình lấy theo nhà bạn');
    expect((await c.say('lưu đi')).answer?.text).toContain('Đã lưu');
    expect(
      await prisma.farm.findFirst({ where: { householdId } }),
    ).toMatchObject({ displayName: 'Vườn nhà', provinceCode, communeCode });
  });

  it('một nhãn đang hiện, để sau và xem lại thẻ không gọi LLM', async () => {
    const c = await conversation();
    await fertilised(c);
    await c.say(
      'mai có mưa không nhỉ',
      call('read_weather', 'mai có mưa không nhỉ'),
    );
    expect((await c.say('Phân đạm.')).kind).toBe('PROPOSAL');
    expect((await c.payloads())[0]).toMatchObject({
      productText: 'Phân đạm',
    });
    await c.say(
      'mai có mưa không nhỉ',
      call('read_weather', 'mai có mưa không nhỉ'),
    );
    const before = await c.events();
    const shown = await c.say('lưu đi');
    expect(shown.kind).toBe('PROPOSAL');
    expect(await c.events()).toBe(before);
    await c.say('lưu đi');
    expect(await c.events()).toBe(before + 1);
  });

  it('nhãn trả lời một câu hỏi khác thì không điền vào bản nháp', async () => {
    const c = await conversation();
    const text = 'tôi vừa tưới nước';
    await c.say(text, call('propose_care_log', text, { activity: 'watering' }));
    const before = await c.payloads();
    expect(before).toHaveLength(1);
    const asks = 'thu hoạch được chưa';
    const which = await c.say(asks, call('check_harvest_safety', asks));
    expect(which.kind).toBe('CLARIFY');
    const label = which.clarification?.options.find((option) =>
      option.label.includes('Dưa leo'),
    )?.label;
    c.plan.mockReset();
    c.plan.mockResolvedValue({
      modelVersion: 'plan-model',
      promptVersion: 'plan.v1',
      calls: [call('check_harvest_safety', label ?? '')],
    });
    await c.send(label ?? '');
    expect(await c.payloads()).toEqual(before);
  });

  it('"không biết mai có mưa không nhỉ" là câu hỏi, không hoãn ô', async () => {
    const c = await conversation();
    await fertilised(c);
    const text = 'không biết mai có mưa không nhỉ';
    const answer = await c.say(text, call('read_weather', text));
    expect(answer.kind).toBe('ANSWER');
    const [session] = await c.sessions();
    const [draft] = await prisma.entityDraft.findMany({
      where: { sessionId: session?.id },
    });
    expect(JSON.stringify(draft?.fieldProvenance)).not.toContain('deferred');
  });

  it('"năm cân chứ" với hai việc: hỏi việc nào rồi chỉ sửa lần bón', async () => {
    const c = await conversation();
    const text = 'hôm nay tôi tưới rau muống và bón phân NPK cho cải ngọt';
    await c.say(
      text,
      call('propose_care_log', text, {
        unit: 'rau muống',
        activity: 'watering',
      }),
      call('propose_input_application', text, { unit: 'cải ngọt' }),
    );
    const before = await c.payloads();
    expect(before).toHaveLength(2);
    const which = await c.say(
      'năm cân chứ',
      change({ field: 'quantity', action: 'SET', said: 'năm cân' }),
    );
    expect(which.clarification?.question).toBe('Bạn muốn sửa việc nào?');
    expect(which.clarification?.options).toHaveLength(2);
    expect(await c.metadata()).toMatchObject({ awaitingItem: true });
    expect(await c.payloads()).toEqual(before);
    const fixed = await c.say(
      'luống cải ngọt',
      change({
        field: 'quantity',
        action: 'SET',
        said: 'năm cân',
        item:
          before.findIndex(
            (payload) => payload.intent === 'record_input_application',
          ) + 1,
      }),
    );
    expect(c.plan.mock.calls[0]?.[0].user).toContain(
      'năm cân chứ. luống cải ngọt',
    );
    expect(fixed.kind).toBe('PROPOSAL');
    const after = await c.payloads();
    expect(after).toEqual(
      before.map((payload) =>
        payload.intent === 'record_input_application'
          ? { ...payload, quantity: '5 kg' }
          : payload,
      ),
    );
  });

  it('sửa nơi phun và hỏi thu hoạch: đổi luống, yêu cầu lưu trước', async () => {
    const c = await conversation();
    const spray = 'hôm nay tôi phun thuốc cho cải ngọt';
    await c.say(
      spray,
      call('propose_input_application', spray, { unit: 'cải ngọt' }),
    );
    const text = 'à nhầm, phun cho dưa leo cơ, thế dưa leo hái được chưa';
    const reply = await c.say(
      text,
      change({ field: 'unit', action: 'SET', said: 'dưa leo' }),
      call('check_harvest_safety', 'dưa leo hái được chưa', {
        unit: 'dưa leo',
      }),
    );
    expect((await c.payloads())[0]).toMatchObject({
      unitId: c.beds['Dưa leo'],
    });
    expect(
      `${reply.answer?.text ?? ''} ${reply.clarification?.question ?? ''}`,
    ).toContain('Lưu lần dùng này xong mình mới tính được ngày thu hoạch.');
    expect(reply.readAnswer).toBeUndefined();
    expect(c.h.safety.evaluatePreHarvest).not.toHaveBeenCalled();
    expect((await c.metadata()).plan).toMatchObject({
      guards: expect.arrayContaining(['UNSAVED_SPRAY']),
    });
  });

  it('câu sửa chưa đọc được rồi "ừ": chưa lưu, hiện lại thẻ', async () => {
    const c = await conversation();
    const text = 'hôm nay tôi thu hoạch rau muống được 20 kg loại tốt';
    const card = await c.say(
      text,
      call('propose_harvest', text, { unit: 'rau muống' }),
    );
    expect(card.kind).toBe('PROPOSAL');
    const before = await c.events();
    const again = await c.say(
      'cỡ hai ba chục gì đấy',
      change({ field: 'quantity', action: 'SET', said: 'hai ba chục' }),
    );
    expect(again.clarification?.question).toContain('Mình chưa nghe rõ lượng');
    expect(await c.metadata()).toMatchObject({ awaitingFix: true });
    const shown = await c.say('ừ');
    expect(shown.kind).toBe('PROPOSAL');
    expect(shown.answer?.text).toContain('chưa lưu');
    expect(shown.answer?.text).toContain('20 kg');
    expect(await c.events()).toBe(before);
    await c.say('ừ');
    expect(await c.events()).toBe(before + 1);
  });

  it('vừa trả lời vừa hỏi: có cả câu trả lời lẫn thẻ, nội dung lưu cả hai', async () => {
    const c = await conversation();
    await fertilised(c);
    const text = 'phân chuồng, mà mai có mưa không nhỉ';
    const reply = await c.say(
      text,
      change({ field: 'product', action: 'SET', said: 'phân chuồng' }),
      call('read_weather', 'mai có mưa không nhỉ'),
    );
    expect(reply.kind).toBe('PROPOSAL');
    expect(reply.answer?.text).toContain('bón phân chuồng');
    expect(reply.readAnswer?.text).toBeTruthy();
    expect(reply.readAnswer?.text).not.toContain('phân chuồng');
    const { content } = await c.metadata();
    expect(content).toContain(reply.answer?.text);
    expect(content).toContain(reply.readAnswer?.text);
  });

  it('trả lời kèm việc chưa làm: điền ô, nói việc kia chưa ghi', async () => {
    const c = await conversation();
    await fertilised(c);
    const text = 'phân NPK, còn thuốc thì mai tôi mới phun';
    const reply = await c.say(
      text,
      change({ field: 'product', action: 'SET', said: 'phân NPK' }),
      call('propose_input_application', 'thuốc thì mai tôi mới phun'),
    );
    expect(reply.kind).toBe('PROPOSAL');
    expect(reply.answer?.text).toContain('Việc chưa làm thì mình chưa ghi.');
    expect(await c.payloads()).toHaveLength(1);
  });

  it('thêm việc giữ đúng ngày dù LLM trích thiếu chữ "hôm qua"', async () => {
    const c = await conversation();
    const water = 'hôm nay tôi tưới rau muống';
    await c.say(
      water,
      call('propose_care_log', water, {
        unit: 'rau muống',
        activity: 'watering',
      }),
    );
    await c.say(
      'hôm qua thì tôi có làm cỏ cải ngọt nữa',
      call('propose_care_log', 'tôi có làm cỏ cải ngọt', {
        unit: 'cải ngọt',
        activity: 'weeding',
      }),
    );
    const [first, second] = await c.payloads();
    expect(first).toMatchObject({ eventType: 'watering' });
    expect(dayOf(first?.occurredAt)).toBe(vnDay(0));
    expect(second).toMatchObject({
      eventType: 'weeding',
      unitId: c.beds['Cải ngọt'],
    });
    expect(dayOf(second?.occurredAt)).toBe(vnDay(-1));
  });

  it('bản nháp vừa được lưu lúc LLM đang đọc: báo lại, không mở phiên mới', async () => {
    const c = await conversation();
    const water = 'hôm nay tôi tưới rau muống';
    const card = await c.say(
      water,
      call('propose_care_log', water, {
        unit: 'rau muống',
        activity: 'watering',
      }),
    );
    c.plan.mockReset();
    c.plan.mockImplementationOnce(async () => {
      await c.h.capture.confirm(c.home.actor, card.captureSessionId ?? '', {
        draftVersion: card.draftVersion ?? 0,
        idempotencyKey: `tap-${card.captureSessionId}`,
      });
      return {
        modelVersion: 'plan-model',
        promptVersion: 'plan.v1',
        calls: [change({ field: 'date', action: 'SET', said: 'hôm qua' })],
      };
    });
    const reply = await c.h.assistant.sendMessage(c.home.actor, {
      conversationId: card.conversationId,
      text: 'à hôm qua cơ',
      modality: 'TEXT',
    });
    expect(reply.answer?.text).toContain('Bản này đã lưu vào hồ sơ rồi');
    expect(await c.sessions()).toHaveLength(1);
  });

  describe('khi LLM không đọc được', () => {
    const declare = async (c: Conversation) => {
      const text = 'tôi muốn nuôi một đàn vịt';
      await c.say(text, call('propose_planting', text, { speciesText: 'vịt' }));
    };

    it('quá giờ thì "mười mét vuông" vẫn điền bằng luật', async () => {
      const c = await conversation();
      const text = 'hôm nay tôi mới nuôi một đàn vịt 20 con';
      const asked = await c.say(
        text,
        call('propose_planting', text, { speciesText: 'vịt' }),
      );
      expect(asked.clarification?.question).toContain('mét vuông');
      await c.sayWhenDown('mười mét vuông');
      expect(await c.payloads()).toContainEqual(
        expect.objectContaining({ areaM2: 10 }),
      );
      expect(c.h.extractSpy).not.toHaveBeenCalled();
    });

    it('quá giờ ở thẻ: luật sửa được thì sửa, không thì hỏi lại', async () => {
      const c = await conversation();
      const water = 'hôm nay tôi tưới rau muống';
      await c.say(
        water,
        call('propose_care_log', water, {
          unit: 'rau muống',
          activity: 'watering',
        }),
      );
      const before = await c.payloads();
      const asked = await c.sayWhenDown('tôi làm cỏ chứ có tưới đâu');
      expect(asked.clarification?.question).toContain('sửa chỗ nào');
      expect(await c.payloads()).toEqual(before);
      const fixed = await c.sayWhenDown('không phải, hôm qua cơ');
      expect(fixed.kind).toBe('PROPOSAL');
      expect(dayOf((await c.payloads())[0]?.occurredAt)).toBe(vnDay(-1));
      const after = await c.payloads();
      const answer = await c.sayWhenDown('sao lá rau muống bị vàng thế nào');
      expect(answer.kind).toBe('ANSWER');
      expect(await c.payloads()).toEqual(after);
      // One reading per sentence, even a failed one.
      expect(c.h.extractSpy).not.toHaveBeenCalled();
    });

    it('hết lượt: không ghi câu hỏi vào hồ sơ, nhắc câu đang hỏi', async () => {
      const c = await conversation();
      await declare(c);
      const before = await c.payloads();
      c.plan.mockReset();
      c.plan.mockRejectedValue(
        new DomainError('AI_DAILY_LIMIT', 'hết lượt', 429),
      );
      const [session] = await c.sessions();
      const limited = await c.h.assistant.sendMessage(c.home.actor, {
        conversationId: session?.conversationId ?? undefined,
        text: 'mai có mưa không nhỉ',
        modality: 'TEXT',
      });
      expect(limited.kind).toBe('ANSWER');
      expect(limited.answer?.text).toContain('Mình vẫn giữ bản nháp.');
      expect(limited.answer?.text).toContain('nuôi vịt khi nào');
      expect(await c.payloads()).toEqual(before);
      expect(c.h.extractSpy).not.toHaveBeenCalled();
    });
  });

  it.each(['AI_DAILY_LIMIT', 'RATE'])(
    'hết lượt (%s) khi đang hỏi phân đã dùng: không ghi gì vào hồ sơ',
    async (limit) => {
      const c = await conversation();
      await fertilised(c);
      const before = await c.payloads();
      const [session] = await c.sessions();
      if (limit === 'RATE') {
        await prisma.aiCallLog.createMany({
          data: Array.from({ length: 40 }, () => ({
            requestId: uuidv7(),
            useCase: 'assistant.plan',
            provider: 'test',
            model: 'test',
            householdId: c.home.householdId,
            status: 'SUCCESS' as const,
            latencyMs: 1,
          })),
        });
      }
      c.plan.mockReset();
      c.plan.mockRejectedValue(
        new DomainError('AI_DAILY_LIMIT', 'hết lượt', 429),
      );
      const reply = await c.h.assistant.sendMessage(c.home.actor, {
        conversationId: session?.conversationId ?? undefined,
        text: 'mai có mưa không nhỉ',
        modality: 'TEXT',
      });
      expect(c.plan).toHaveBeenCalledTimes(limit === 'RATE' ? 0 : 1);
      expect(reply.kind).toBe('ANSWER');
      expect(reply.answer?.text).toContain('Bạn đã bón loại phân nào?');
      expect(await c.payloads()).toEqual(before);
      expect(c.h.extractSpy).not.toHaveBeenCalled();
    },
  );

  it('trồng dự kiến: từ câu đầu đến lúc lưu', async () => {
    const c = await conversation();
    const text = 'tôi muốn trồng cà chua';
    const asked = await c.say(
      text,
      call('propose_planting', text, { speciesText: 'cà chua' }),
    );
    expect(asked.kind).toBe('CLARIFY');
    const dated = await c.say(
      'cái thứ hai, rộng độ ba chục mét',
      change(
        { field: 'date', action: 'SET', said: 'cái thứ hai' },
        { field: 'area', action: 'SET', said: 'độ ba chục mét' },
      ),
    );
    expect(dated.kind).toBe('PROPOSAL');
    const moved = await c.say(
      'à ngày kia cơ',
      change({ field: 'date', action: 'SET', said: 'ngày kia' }),
    );
    expect(moved.kind).toBe('PROPOSAL');
    await c.say('lưu đi');
    const units = await prisma.productionUnit.findMany({
      where: {
        speciesLabel: 'Cà chua',
        site: { farm: { householdId: c.home.householdId } },
      },
      include: { site: true },
    });
    expect(units).toHaveLength(1);
    expect(units[0]?.site.areaM2).toBe(30);
    expect(dayOf(units[0]?.startDate)).toBe(vnDay(2));
  });

  it('nuôi đàn: sửa số con không đổi diện tích, rồi lưu', async () => {
    const c = await conversation();
    const text = 'hôm qua tôi mới nuôi đàn vịt';
    await c.say(text, call('propose_planting', text, { speciesText: 'vịt' }));
    await c.say(
      'hai chục con, chuồng độ chục mét',
      change(
        { field: 'count', action: 'SET', said: 'hai chục con' },
        { field: 'area', action: 'SET', said: 'độ chục mét' },
      ),
    );
    const card = await c.say(
      'à không phải, ba mươi con',
      change({ field: 'count', action: 'SET', said: 'ba mươi con' }),
    );
    expect(card.kind).toBe('PROPOSAL');
    await c.say('lưu đi');
    const [flock] = await prisma.productionUnit.findMany({
      where: {
        domain: 'LIVESTOCK',
        site: { farm: { householdId: c.home.householdId } },
      },
      include: { site: true },
    });
    expect(flock).toMatchObject({ stockCount: 30, site: { areaM2: 10 } });
    expect(dayOf(flock?.startDate)).toBe(vnDay(-1));
  });

  it('phun thuốc: "Confidor" không điền, đúng tên và ngày mới lưu', async () => {
    const c = await conversation();
    const id = uuidv7();
    const name = `Thuocthu${id.slice(-6)}`;
    await prisma.product.create({
      data: {
        id,
        productKey: `T_${id}`,
        name,
        activeIngredient: 'thử',
        status: 'APPROVED',
      },
    });
    try {
      const text = 'hôm nay tôi phun thuốc cho cải ngọt';
      await c.say(
        text,
        call('propose_input_application', text, { unit: 'cải ngọt' }),
      );
      const unknown = await c.say(
        'Confidor',
        change({
          field: 'product',
          action: 'SET',
          said: 'Confidor',
          option: name,
        }),
      );
      expect(unknown.clarification?.question).toContain('Mình chưa nghe rõ');
      expect((await c.payloads())[0]).not.toHaveProperty('productKey');
      const later = await c.say(
        `${name}, mà mai tôi mới phun`,
        change(
          { field: 'product', action: 'SET', said: name },
          { field: 'date', action: 'SET', said: 'mai' },
        ),
      );
      expect(later.clarification?.question).toContain('Việc này chưa làm');
      expect(dayOf((await c.payloads())[0]?.occurredAt)).toBe(vnDay(0));
      const card = await c.say(
        'thôi nhầm, hôm kia',
        change({ field: 'date', action: 'SET', said: 'hôm kia' }),
      );
      expect(card.kind).toBe('PROPOSAL');
      await c.say('lưu đi');
      const [event] = await prisma.eventLog.findMany({
        where: {
          householdId: c.home.householdId,
          eventType: 'PESTICIDE_APPLICATION',
        },
      });
      expect(event?.payload).toMatchObject({ productKey: `T_${id}` });
      expect(dayOf(event?.occurredAt)).toBe(vnDay(-2));
    } finally {
      await prisma.product.deleteMany({ where: { id } });
    }
  });
});
