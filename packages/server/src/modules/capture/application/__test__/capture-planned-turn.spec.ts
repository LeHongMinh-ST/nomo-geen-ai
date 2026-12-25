import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtractedIntent } from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import type { DraftChange } from '../../domain/draft-items.js';
import { PLANTING_SCALE_SLOT } from '../../domain/planting-scale.js';
import {
  applyPlannedTurn,
  type PlannedTurn,
  problemPrompt,
} from '../drafting/capture-planned-turn.js';
import {
  builder,
  DAY,
  fert,
  household,
  NOW,
  planting,
  UNITS,
  water,
} from './draft-fixtures.js';

const did = (
  intent: string,
  rawQuote: string,
  slots: Record<string, unknown> = {},
): ExtractedIntent => ({ intent, slots, confidence: 1, rawQuote });

async function turn(
  drafts: CaptureDraftInput[],
  text: string,
  plan: { changes?: DraftChange[]; newItems?: ExtractedIntent[] } & Partial<
    Pick<PlannedTurn, 'problems'>
  >,
  askedSlot?: string,
) {
  const before = structuredClone(drafts);
  const result = await applyPlannedTurn(
    builder,
    drafts,
    { draftVersion: 1, changes: [], newItems: [], ...plan },
    {
      text,
      source: 'user_text',
      modality: 'TEXT',
      householdId: 'hh-1',
      units: UNITS,
      // The bed on screen must not stand in for a bed that was named.
      sessionContext: { unitId: 'u2', siteId: 's-u2' },
      existingHousehold: {},
      options: [],
      ...(askedSlot ? { askedSlot } : {}),
    },
  );
  // The open draft is only replaced by the caller, once everything was read.
  expect(drafts).toEqual(before);
  return { ...result, payloads: result.drafts.map((draft) => draft.payload) };
}
const DROP = { field: 'activity', action: 'DROP' } as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => vi.useRealTimers());

describe('applyPlannedTurn', () => {
  it.each([
    ['5', '5, sáng nay tôi thu hoạch 15 kg rau muống', '15'],
    [
      'hai ký',
      'hai ký với lại sáng nay tôi thu hoạch mười hai ký rau muống',
      '12',
    ],
  ])('lời trích "%s" không cắt vào số lớn hơn', async (said, text, amount) => {
    const heard = text.slice(text.indexOf('sáng nay'));
    const { payloads } = await turn([fert()], text, {
      changes: [{ field: 'quantity', action: 'SET', said }],
      newItems: [did('record_harvest', heard, {})],
    });
    const harvested = payloads.find((p) => p.intent === 'record_harvest');
    expect(String(harvested?.quantity)).toBe(amount);
  });

  it.each([
    'tôi làm cỏ mới đúng chứ có tưới đâu',
    'tôi làm cỏ chứ có tưới đâu',
  ])('đổi loại việc vẫn giữ ngày cũ: %s', async (text) => {
    const old = water({
      occurredAt: DAY('2026-12-23'),
      timePrecision: 'DAY',
    });
    const day = old.payload.occurredAt;
    const { payloads } = await turn([old], text, {
      changes: [{ ...DROP, said: 'tưới' }],
      newItems: [
        did('log_care_event', 'tôi làm cỏ mới đúng', { eventType: 'weeding' }),
      ],
    });
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      eventType: 'weeding',
      occurredAt: day,
    });
  });
  it.each([
    ['tôi nuôi vịt hai mươi con ở chuồng 40 mét vuông', 1],
    ['tôi còn nuôi thêm vịt hai mươi con ở chuồng 40 mét vuông nữa', 2],
  ])(
    'kể lại lứa đang khai không thành lứa thứ hai: %s',
    async (text, flocks) => {
      const { payloads } = await turn(
        planting(),
        text,
        {
          newItems: [
            did('create_crop_planting', text, {
              species: 'vịt',
              stockCount: 20,
            }),
          ],
        },
        PLANTING_SCALE_SLOT,
      );
      const units = payloads.filter(
        (payload) => payload.localRef && payload.speciesId,
      );
      expect(units).toHaveLength(flocks);
      if (flocks === 1) expect(units[0]).toMatchObject({ stockCount: 20 });
    },
  );

  it.each([
    ['tôi bón cả phân đạm cho cải ngọt nữa', ['Phân NPK', 'Phân đạm']],
    ['tôi bón cả phân NPK cho cải ngọt nữa', ['Phân NPK']],
  ])(
    'cùng luống, thêm sản phẩm khác là việc mới: %s',
    async (text, products) => {
      const { payloads } = await turn([fert()], text, {
        newItems: [did('record_input_application', text, {})],
      });
      expect(payloads.map((payload) => payload.productText)).toEqual(products);
    },
  );

  it('kể lại việc chưa rõ luống, nay nói rõ luống, vẫn là một việc', async () => {
    const text = 'tôi tưới rau muống hôm qua';
    const { payloads } = await turn(
      [water({ unitId: undefined, siteId: undefined, unitLabel: undefined })],
      text,
      { newItems: [did('log_care_event', text, { eventType: 'watering' })] },
    );
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({ unitId: 'u2' });
  });

  it('thêm việc cùng loại ở luống khác', async () => {
    const text = 'tôi còn tưới cả cải ngọt nữa';
    const { payloads, changed } = await turn([water()], text, {
      newItems: [did('log_care_event', text, { eventType: 'watering' })],
    });
    expect(changed).toBe(true);
    expect(payloads).toMatchObject([
      { eventType: 'watering', unitId: 'u2' },
      { eventType: 'watering', unitId: 'u1' },
    ]);
  });

  it('việc ở nơi chưa có trong vườn vẫn là việc mới, hỏi lại nơi', async () => {
    const text = 'tôi còn tưới cả dưa leo nữa';
    const { payloads } = await turn([water()], text, {
      newItems: [did('log_care_event', text, { eventType: 'watering' })],
    });
    expect(payloads).toHaveLength(2);
    expect(payloads[1]?.unitId).toBeUndefined();
  });

  it('vừa trả lời vừa kể việc khác', async () => {
    const text = 'NPK, mà sáng nay tôi còn tưới rau muống nữa';
    const { payloads, problems } = await turn(
      [fert({ productText: 'bón cải' })],
      text,
      {
        changes: [{ field: 'product', action: 'SET', said: 'NPK' }],
        newItems: [did('log_care_event', text, { eventType: 'watering' })],
      },
      'product',
    );
    expect(problems).toEqual([]);
    expect(payloads[0]).toMatchObject({
      productText: 'Phân NPK',
      occurredAt: DAY('2026-12-24'),
    });
    expect(payloads[1]).toMatchObject({
      eventType: 'watering',
      unitId: 'u2',
      note: 'mà sáng nay tôi còn tưới rau muống nữa',
    });
    expect(String(payloads[1]?.occurredAt)).toMatch(/^2026-12-2[45]T/);
  });

  it('đổi tưới thành phun: giữ luống và ngày', async () => {
    const text = 'tôi phun thuốc AbaGreen chứ có tưới đâu';
    const { payloads } = await turn(
      [water({ occurredAt: DAY('2026-12-23'), timePrecision: 'DAY' })],
      text,
      {
        changes: [{ ...DROP, said: 'có tưới đâu' }],
        newItems: [did('record_input_application', text)],
      },
    );
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      intent: 'record_input_application',
      eventType: 'pesticide_application',
      productKey: 'ABAGREEN_3_6EC',
      unitId: 'u2',
      appliedAt: '2026-12-23',
      occurredAt: DAY('2026-12-23'),
    });
  });

  it('tên thuốc còn nguyên dù LLM trích nó vào lệnh bỏ việc cũ', async () => {
    const text = 'tôi phun thuốc AbaGreen chứ có tưới đâu';
    const { payloads } = await turn([water()], text, {
      changes: [{ ...DROP, said: 'phun thuốc AbaGreen' }],
      newItems: [did('record_input_application', text)],
    });
    expect(payloads).toMatchObject([
      { eventType: 'pesticide_application', productKey: 'ABAGREEN_3_6EC' },
    ]);
  });

  it('nói ngày và luống khác thì theo lời mới', async () => {
    const text = 'hôm qua tôi làm cỏ cải ngọt chứ có tưới đâu';
    const { payloads } = await turn([water()], text, {
      changes: [{ ...DROP, said: 'có tưới đâu' }],
      newItems: [did('log_care_event', text, { eventType: 'weeding' })],
    });
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      eventType: 'weeding',
      unitId: 'u1',
      occurredAt: DAY('2026-12-24'),
    });
  });

  it('nhắc lại việc đang mở thì không thêm việc', async () => {
    const text = 'thì tôi tưới rau muống mà';
    const { payloads } = await turn([water(), fert()], text, {
      newItems: [did('log_care_event', text, { eventType: 'watering' })],
    });
    expect(payloads).toHaveLength(2);
    const where = 'tôi tưới cải ngọt';
    const filled = await turn(
      [water({ unitId: undefined, siteId: undefined })],
      where,
      { newItems: [did('log_care_event', where, { eventType: 'watering' })] },
      'target',
    );
    expect(filled.payloads).toHaveLength(1);
    expect(filled.payloads[0]?.unitId).toBe('u1');
  });

  it('bỏ hết mà không có việc mới thì giữ nguyên và hỏi', async () => {
    const drafts = [water()];
    const result = await turn(drafts, 'tôi có tưới đâu', { changes: [DROP] });
    expect(result).toMatchObject({ emptied: true, changed: false });
    expect(result.drafts).toEqual(drafts);
  });

  it('đang khai hồ sơ hộ thì chưa nhận việc mới', async () => {
    const text = 'sáng nay tôi tưới rau muống';
    const { payloads, changed } = await turn([household()], text, {
      newItems: [did('log_care_event', text, { eventType: 'watering' })],
    });
    expect(payloads).toHaveLength(1);
    expect(changed).toBe(false);
  });

  it('thêm một lứa trồng không dính vào lứa đang mở', async () => {
    const text = 'tôi còn trồng 20 m² rau muống nữa';
    const { payloads } = await turn(planting({ stockCount: 20 }), text, {
      newItems: [did('create_crop_planting', text)],
    });
    expect(payloads.slice(0, 3)).toEqual(
      planting({ stockCount: 20 }).map((draft) => draft.payload),
    );
    expect(
      payloads.filter((payload) => payload.speciesLabel === 'Rau muống'),
    ).not.toHaveLength(0);
  });

  it('ô không tin được từ bước đọc câu vẫn được hỏi lại', async () => {
    const { problems } = await turn([fert()], 'năm hay sáu cân ấy', {
      problems: [{ field: 'quantity', reason: 'UNREADABLE' }],
    });
    expect(problemPrompt(problems)?.text).toBe('Mình chưa nghe rõ lượng.');
    expect(problemPrompt([])).toBeNull();
  });
});
