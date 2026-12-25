import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import type { DraftChange } from '../../domain/draft-items.js';
import { readPastDay } from '../drafting/capture-draft-changes.js';
import {
  builder,
  DAY,
  farm,
  fert,
  harvest,
  household,
  NOW,
  plan,
  planting,
  spray,
  UNITS,
  water,
  work,
} from './draft-fixtures.js';

const set = (
  field: DraftChange['field'],
  said: string,
  extra: Partial<DraftChange> = {},
): DraftChange => ({ field, action: 'SET', said, ...extra });

async function apply(
  drafts: CaptureDraftInput[],
  changes: DraftChange[],
  ctx: {
    text?: string;
    askedSlot?: string;
    options?: Array<{ value: string; label: string }>;
  } = {},
) {
  const before = structuredClone(drafts);
  const result = await builder.applyChanges(drafts, changes, {
    text: ctx.text ?? changes.map((change) => change.said ?? '').join(', '),
    source: 'user_text',
    units: UNITS,
    options: ctx.options ?? [],
    ...(ctx.askedSlot ? { askedSlot: ctx.askedSlot } : {}),
    householdId: 'hh-1',
  });
  return { result, before, payloads: drafts.map((draft) => draft.payload) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => vi.useRealTimers());

const OPTIONS = {
  start: ['Hôm nay', 'Ngày mai', 'Tuần sau'].map((label) => ({
    value: label,
    label,
  })),
  fertilizer: ['Phân chuồng', 'Phân NPK', 'Phân đạm', 'Phân hữu cơ'].map(
    (label) => ({ value: label, label }),
  ),
};

/** Each row of the field table: what is on the card, what is said, the keys that change. */
const ROWS: Array<
  [
    name: string,
    drafts: () => CaptureDraftInput[],
    change: DraftChange,
    index: number,
    expected: Record<string, unknown>,
  ]
> = [
  [
    'unit: điền luống',
    () => [
      water({ unitId: undefined, siteId: undefined, unitLabel: undefined }),
    ],
    set('unit', 'luống cải ngọt'),
    0,
    { unitId: 'u1', siteId: 's-u1', unitLabel: 'Cải ngọt - Luống 1' },
  ],
  [
    'unit: sửa luống, bỏ việc trong lịch của nơi cũ',
    () => [water({ careTaskIds: ['t1'], careTaskLabel: 'Tưới nước' })],
    set('unit', 'cải ngọt'),
    0,
    {
      unitId: 'u1',
      siteId: 's-u1',
      unitLabel: 'Cải ngọt - Luống 1',
      careTaskIds: undefined,
      careTaskLabel: undefined,
    },
  ],
  [
    'unit: đổi sang đàn gà thì hỏi lại loại nông sản',
    () => [spray()],
    set('unit', 'gà thả vườn'),
    0,
    {
      unitId: 'u3',
      siteId: 's-u3',
      unitLabel: 'Gà thả vườn - Chuồng 1',
      outputType: undefined,
    },
  ],
  [
    'activity: điền',
    () => [water({ eventType: '' })],
    set('activity', 'làm cỏ'),
    0,
    { eventType: 'weeding' },
  ],
  [
    'activity: sửa, kiểm tra là quan sát',
    () => [water()],
    set('activity', 'kiểm tra'),
    0,
    { eventType: 'observation' },
  ],
  [
    'date chăm sóc: sửa',
    () => [water()],
    set('date', 'hôm qua'),
    0,
    { occurredAt: DAY('2026-12-24'), timePrecision: 'DAY' },
  ],
  [
    'date thu hoạch: sửa',
    () => [harvest()],
    set('date', 'hôm kia'),
    0,
    { occurredAt: DAY('2026-12-23'), timePrecision: 'DAY' },
  ],
  [
    'date bón: điền',
    () => [
      fert({
        appliedAt: undefined,
        occurredAt: undefined,
        timePrecision: undefined,
      }),
    ],
    set('date', 'ba ngày trước'),
    0,
    {
      appliedAt: '2026-12-22',
      occurredAt: DAY('2026-12-22'),
      timePrecision: 'DAY',
    },
  ],
  [
    'date bón: sửa',
    () => [fert()],
    set('date', 'hôm nay'),
    0,
    {
      appliedAt: '2026-12-25',
      occurredAt: expect.stringMatching(/^2026-12-25T/) as unknown as string,
    },
  ],
  [
    'date trồng dự kiến: điền',
    () => plan(),
    set('date', 'ngày kia'),
    1,
    { startDate: '2026-12-27' },
  ],
  [
    'date trồng dự kiến: sửa',
    () => plan({ startDate: '2026-12-26' }),
    set('date', 'tuần sau'),
    1,
    { startDate: '2027-01-01' },
  ],
  [
    'date nuôi: sửa',
    () => planting(),
    set('date', 'hôm qua'),
    1,
    { startDate: '2026-12-24' },
  ],
  [
    'date dời lịch: sửa, có giờ',
    () => [
      work('CARE_PLAN', {
        intent: 'reschedule_care_task',
        dueDate: '2026-12-26',
      }),
    ],
    set('date', '7 giờ sáng ngày kia'),
    0,
    { dueDate: '2026-12-27', dueTime: '07:00' },
  ],
  [
    'product phân: điền',
    () => [fert({ productText: 'hôm qua tôi bón cải' })],
    set('product', 'phân trùn quế'),
    0,
    { productText: 'Phân trùn quế' },
  ],
  [
    'product phân: sửa, bỏ mã cũ',
    () => [fert({ productKey: 'OLD', productVersion: 1 })],
    set('product', 'lân nha'),
    0,
    {
      productText: 'Phân lân',
      productKey: undefined,
      productVersion: undefined,
    },
  ],
  [
    'product thuốc: điền',
    () => [
      spray({
        productKey: undefined,
        productVersion: undefined,
        productText: 'phun',
      }),
    ],
    set('product', 'AbaGreen'),
    0,
    {
      productKey: 'ABAGREEN_3_6EC',
      productVersion: 1,
      productText: 'AbaGreen 3.6EC',
    },
  ],
  [
    'product thuốc: sửa',
    () => [spray()],
    set('product', 'ToltraVet'),
    0,
    { productKey: 'TOLTRAVET', productVersion: 2, productText: 'ToltraVet' },
  ],
  [
    'quantity bón: điền',
    () => [fert()],
    set('quantity', 'bốn ký rưỡi'),
    0,
    { quantity: '4.5 kg' },
  ],
  [
    'quantity bón: sửa',
    () => [fert({ quantity: '5 kg' })],
    set('quantity', 'bảy cân'),
    0,
    { quantity: '7 kg' },
  ],
  [
    'quantity thu hoạch: điền',
    () => [harvest({ quantityUnknown: true })],
    set('quantity', 'chừng bảy ký'),
    0,
    {
      quantity: 7,
      quantityUnit: 'kg',
      quantityApprox: true,
      quantityUnknown: undefined,
    },
  ],
  [
    'quantity thu hoạch: sửa',
    () => [harvest({ quantity: 7, quantityUnit: 'kg', quantityApprox: true })],
    set('quantity', 'mười hai ký'),
    0,
    { quantity: 12, quantityApprox: undefined },
  ],
  [
    'area chuồng: điền, độ chục mét',
    () => planting(),
    set('area', 'độ chục mét'),
    0,
    { areaM2: 10 },
  ],
  [
    'area chuồng: sửa, dài nhân rộng',
    () => planting({}, { areaM2: 10 }),
    set('area', 'bốn mét nhân năm mét'),
    0,
    { areaM2: 20 },
  ],
  [
    'area vườn: điền',
    () => [farm()],
    set('area', '200 mét'),
    0,
    { areaM2: 200 },
  ],
  [
    'area vườn: sửa',
    () => [farm({ areaM2: 200 })],
    set('area', '3 sào'),
    0,
    { areaM2: 1080 },
  ],
  [
    'count đàn: điền',
    () => planting(),
    set('count', 'hai chục con'),
    1,
    { stockCount: 20 },
  ],
  [
    'count đàn: sửa, không đổi diện tích',
    () => planting({ stockCount: 20 }, { areaM2: 10 }),
    set('count', 'ba mươi con'),
    1,
    { stockCount: 30 },
  ],
  [
    'count cây: điền',
    () => plan(),
    set('count', '100 cây'),
    1,
    { plantCount: 100 },
  ],
  [
    'count cây: sửa',
    () => plan({ plantCount: 100 }),
    set('count', '80'),
    1,
    { plantCount: 80 },
  ],
  [
    'outputType: điền',
    () => [spray({ unitId: 'u3', outputType: undefined })],
    set('outputType', 'lấy trứng'),
    0,
    { outputType: 'EGG' },
  ],
  [
    'outputType: sửa',
    () => [spray({ unitId: 'u3', outputType: 'EGG' })],
    set('outputType', 'lấy thịt'),
    0,
    { outputType: 'MEAT' },
  ],
  [
    'quality: điền',
    () => [harvest({ qualityUnknown: true })],
    set('quality', 'khá'),
    0,
    { quality: 'fair', qualityUnknown: undefined },
  ],
  [
    'quality: sửa',
    () => [harvest({ quality: 'fair' })],
    set('quality', 'rất tốt'),
    0,
    { quality: 'excellent' },
  ],
  [
    'location: điền',
    () => [farm()],
    set('location', 'xã Đông Anh thành phố Hà Nội'),
    0,
    { provinceCode: '01', communeCode: '00454' },
  ],
  [
    'location: sửa địa bàn hộ',
    () => [household({ provinceCode: '79', communeCode: '1' })],
    set('location', 'xã Đông Anh Hà Nội'),
    0,
    { provinceCode: '01', communeCode: '00454' },
  ],
  [
    'soil: điền',
    () => [farm()],
    set('soil', 'đất pha cát'),
    0,
    { soilType: 'đất pha cát' },
  ],
  [
    'soil: sửa',
    () => [farm({ soilType: 'đất thịt' })],
    set('soil', 'đất pha cát'),
    0,
    { soilType: 'đất pha cát' },
  ],
  [
    'pastInput: điền',
    () => [farm()],
    set('pastInput', 'phân chuồng'),
    0,
    { baselineInputNote: 'phân chuồng' },
  ],
  [
    'purpose: điền',
    () => [farm()],
    set('purpose', 'để ăn'),
    0,
    { purpose: 'để ăn' },
  ],
  [
    'name: sửa',
    () => [farm({ displayName: 'Vườn nhà' })],
    set('name', 'Vườn bà Tư'),
    0,
    { displayName: 'Vườn bà Tư' },
  ],
];

describe('applyDraftChanges theo bảng ô thông tin', () => {
  it.each(ROWS)('%s', async (_name, build, change, index, expected) => {
    const drafts = build();
    const { result, before, payloads } = await apply(drafts, [change]);
    expect(result).toMatchObject({ changed: true, problems: [] });
    // Everything outside the named keys is exactly what it was.
    expect(payloads).toEqual(
      before.map((draft, at) =>
        at === index ? { ...draft.payload, ...expected } : draft.payload,
      ),
    );
  });

  it('chưa nghĩ ra tên vườn thì đặt tạm, không hỏi lại mãi', async () => {
    const asked = { text: 'tôi chưa nghĩ ra tên.', askedSlot: 'farmName' };
    for (const change of [
      { field: 'name', action: 'DEFER' } as const,
      set('name', 'bạn có thể tự đặt cho tôi được không'),
    ]) {
      const { result, payloads } = await apply([farm()], [change], asked);
      expect(result).toMatchObject({ changed: true, problems: [] });
      expect(payloads[0]).toMatchObject({ displayName: 'Vườn nhà' });
    }
  });

  it('để sau không đổi tên vườn đã có', async () => {
    const later: DraftChange = { field: 'name', action: 'DEFER' };
    const named = await apply([farm({ displayName: 'Vườn bà Tư' })], [later]);
    expect(named.payloads[0]?.displayName).toBe('Vườn bà Tư');
    const update = farm({ intent: 'update_farm_profile' });
    const { payloads } = await apply([update], [later]);
    expect(payloads[0]).not.toHaveProperty('displayName');
  });

  it('species: điền khi chưa biết loài', async () => {
    const drafts = plan({
      speciesId: undefined,
      speciesLabel: undefined,
      catalogStatus: undefined,
    });
    const { payloads } = await apply(drafts, [set('species', 'rau muống')]);
    expect(payloads[1]).toMatchObject({
      speciesLabel: 'Rau muống',
      catalogStatus: 'VERIFIED',
      planned: true,
    });
    const other = await apply(plan(), [set('species', 'vịt')]);
    expect(other.result.problems).toEqual([
      { field: 'species', reason: 'UNSUPPORTED_FIELD' },
    ]);
  });

  it('sửa loài đổi tên khu vực do hệ thống đặt, giữ tên người dùng đặt', async () => {
    const auto = plan({ startDate: '2026-12-26' });
    const { payloads } = await apply(auto, [set('species', 'cải ngọt')]);
    expect(payloads[0]?.name).toBe('Luống Cải ngọt');
    expect(payloads[1]).toMatchObject({
      speciesLabel: 'Cải ngọt',
      startDate: '2026-12-26',
    });
    const own = plan();
    const name = own[0]?.fieldProvenance[0];
    if (name) Object.assign(name, { source: 'user_text', value: 'Bờ ao' });
    Object.assign(own[0]?.payload ?? {}, { name: 'Bờ ao' });
    expect(
      (await apply(own, [set('species', 'cải ngọt')])).payloads[0]?.name,
    ).toBe('Bờ ao');
  });

  it('dự kiến mà đã trồng rồi thì có nhật ký, đã nuôi mà tuần sau mới nuôi thì không', async () => {
    const started = plan();
    await apply(started, [set('date', 'hôm qua')]);
    expect(started[1]?.payload).toMatchObject({ startDate: '2026-12-24' });
    expect(started[1]?.payload.planned).toBeUndefined();
    expect(started.map((draft) => draft.entityType)).toContain('EVENT_LOG');
    const later = planting();
    await apply(later, [set('date', 'tuần sau')]);
    expect(later[1]?.payload).toMatchObject({
      startDate: '2027-01-01',
      planned: true,
    });
    expect(later).toHaveLength(2);
  });

  it('mục tiêu và nhóm nhạy cảm của hộ', async () => {
    const drafts = [
      household({ displayName: 'Hộ Tư', goals: ['family_food'] }),
    ];
    const { payloads } = await apply(drafts, [
      set('goals', 'bán ra thị trường'),
      set('sensitiveGroups', 'nhà có trẻ nhỏ'),
    ]);
    expect(payloads[0]).toEqual({
      intent: 'update_household_profile',
      displayName: 'Hộ Tư',
      goals: ['market_sale'],
      sensitiveGroups: ['children'],
    });
  });
});

describe('chọn theo thứ tự', () => {
  const ask = { askedSlot: 'plannedStart', options: OPTIONS.start };
  it('"cái thứ hai" là lựa chọn thứ hai, "thứ hai" là thứ Hai', async () => {
    const picked = plan();
    await apply(picked, [set('date', 'cái thứ hai')], ask);
    expect(picked[1]?.payload.startDate).toBe('2026-12-26');
    const monday = plan();
    await apply(monday, [set('date', 'thứ hai')], ask);
    expect(monday[1]?.payload.startDate).toBe('2026-12-28');
  });

  it('đếm được đầu, cuối; vượt danh sách thì không đoán', async () => {
    const about = { askedSlot: 'product', options: OPTIONS.fertilizer };
    const first = [fert({ productText: 'bón' })];
    await apply(first, [set('product', 'cái đầu tiên')], about);
    expect(first[0]?.payload.productText).toBe('Phân chuồng');
    const last = [fert({ productText: 'bón' })];
    await apply(last, [set('product', 'cái cuối cùng ấy')], about);
    expect(last[0]?.payload.productText).toBe('Phân hữu cơ');
    const none = [fert({ productText: 'bón' })];
    const { result, before } = await apply(
      none,
      [set('product', 'cái thứ sáu')],
      about,
    );
    expect(result.problems).toEqual([
      { field: 'product', reason: 'UNREADABLE' },
    ]);
    expect(none[0]?.payload).toEqual(before[0]?.payload);
  });

  it('nhãn LLM chọn dùng cho phân bón, không bao giờ cho thuốc', async () => {
    const label = { value: 'Phân đạm', label: 'Phân đạm' };
    const drafts = [fert()];
    await apply(drafts, [set('product', 'cái loại ấy', { option: label })], {
      askedSlot: 'product',
      options: OPTIONS.fertilizer,
    });
    expect(drafts[0]?.payload.productText).toBe('Phân đạm');
    const medicine = [
      spray({
        productKey: undefined,
        productVersion: undefined,
        productText: 'phun',
      }),
    ];
    const aba = { value: 'ABAGREEN_3_6EC', label: 'AbaGreen 3.6EC' };
    const { result } = await apply(
      medicine,
      [set('product', 'Confidor', { option: aba })],
      { askedSlot: 'product', options: [aba] },
    );
    expect(result).toMatchObject({
      changed: false,
      problems: [{ field: 'product', reason: 'UNREADABLE' }],
    });
    expect(medicine[0]?.payload.productKey).toBeUndefined();
  });
});

describe('ô choice chạy như bấm nút', () => {
  const options = [
    { value: 'site_reuse', label: 'Ghi vào nơi đang có' },
    { value: 'site_new', label: 'Tạo nơi mới' },
  ];
  it.each([
    set('choice', 'cái thứ hai'),
    set('choice', 'nơi mới ấy'),
    set('choice', 'ừ tạo đi', { option: options[1] }),
  ])('chọn chỗ trồng: $said', async (change) => {
    const drafts = planting({}, { duplicateSiteId: 's-old' });
    const { result, payloads } = await apply(drafts, [change], {
      askedSlot: 'siteChoice',
      options,
    });
    expect(result.problems).toEqual([]);
    expect(payloads[0]?.siteChoice).toBe('new');
    expect(payloads[0]).not.toHaveProperty('duplicateSiteId');
  });
});

describe('chọn đúng việc', () => {
  it('sửa việc 2 không đụng việc 1', async () => {
    const drafts = [water(), fert()];
    const { payloads, before } = await apply(
      drafts,
      [set('quantity', 'năm cân', { item: 2 })],
      { text: 'cải ngọt là bón năm cân' },
    );
    expect(payloads[0]).toEqual(before[0]?.payload);
    expect(payloads[1]?.quantity).toBe('5 kg');
  });

  it('không nói việc nào thì hỏi lại', async () => {
    const drafts = [water(), fert()];
    const { result, payloads, before } = await apply(drafts, [
      set('date', 'hôm qua'),
    ]);
    expect(result).toMatchObject({
      changed: false,
      problems: [{ field: 'date', reason: 'ASK_ITEM' }],
    });
    expect(payloads).toEqual(before.map((draft) => draft.payload));
  });

  it('số thứ tự ngược với tên luống trong câu thì hỏi lại', async () => {
    const { result } = await apply(
      [water(), fert()],
      [set('date', 'hôm qua', { item: 1 })],
      { text: 'cải ngọt là hôm qua' },
    );
    expect(result.problems).toEqual([{ field: 'date', reason: 'ASK_ITEM' }]);
  });

  it('LLM đoán số thứ tự mà câu không nêu việc nào thì hỏi lại', async () => {
    for (const change of [
      set('quantity', 'năm cân', { item: 2 }),
      { field: 'activity', action: 'DROP', item: 1 } as DraftChange,
    ]) {
      const drafts = [water(), fert()];
      const { result } = await apply(drafts, [change], { text: 'năm cân chứ' });
      expect(result).toMatchObject({
        changed: false,
        problems: [{ reason: 'ASK_ITEM' }],
      });
    }
  });

  it.each([
    ['cái thứ hai năm cân', 'năm cân'],
    ['phân thì năm cân thôi', 'năm cân'],
    ['lần bón năm cân', 'năm cân'],
    ['bên cải ngọt á, năm cân', 'năm cân'],
  ])('câu có nêu việc: %s', async (text, said) => {
    const { payloads } = await apply(
      [water(), fert()],
      [set('quantity', said, { item: 2 })],
      { text },
    );
    expect(payloads[1]?.quantity).toBe('5 kg');
  });

  it.each([
    ['unit', 'luống cải ngọt'],
    ['choice', 'luống cải ngọt'],
    ['choice', 'cái thứ hai'],
    ['activity', 'cái thứ hai'],
  ] as const)(
    'mục %s "%s" chỉ để trỏ việc thì không hỏi lại',
    async (field, said) => {
      const { result, payloads } = await apply(
        [water(), fert()],
        [set('quantity', 'năm cân', { item: 2 }), set(field, said)],
        { text: `năm cân chứ. ${said}` },
      );
      expect(result.problems).toEqual([]);
      expect(payloads[1]).toMatchObject({ quantity: '5 kg', unitId: 'u1' });
    },
  );

  it.each(['hôm qua', 'hôm qua. cái thứ hai', 'cái thứ hai'])(
    '"cái thứ hai" không phải thứ Hai trong tuần: trích "%s"',
    async (said) => {
      const { result, payloads } = await apply(
        [water(), fert({ occurredAt: NOW, appliedAt: '2026-12-25' })],
        [set('date', said, { item: 2 })],
        { text: 'à nhầm, hôm qua. cái thứ hai' },
      );
      expect(result.problems).toEqual([]);
      expect(payloads[0]?.occurredAt).toBe(NOW);
      expect(payloads[1]?.occurredAt).toBe(DAY('2026-12-24'));
    },
  );

  it.each([undefined, 1])(
    'tên luống trong câu thắng ô đang hỏi (item %s)',
    async (item) => {
      const { result, payloads } = await apply(
        [fert({ unitId: 'u2', productText: undefined }), fert()],
        [set('product', 'đạm', item ? { item } : {})],
        { text: 'luống cải ngọt bón đạm chứ', askedSlot: 'productText' },
      );
      expect(result.problems).toContainEqual({
        field: 'product',
        reason: 'ASK_ITEM',
      });
      expect(payloads[0]?.productText).toBeUndefined();
    },
  );

  it('nơi mới của một việc không bị coi là lời trỏ sang việc khác', async () => {
    const { result } = await apply(
      [water(), fert()],
      [set('quantity', 'năm cân', { item: 2 }), set('unit', 'rau muống')],
      { text: 'bón cho rau muống, năm cân' },
    );
    expect(result.problems).toContainEqual({
      field: 'unit',
      reason: 'ASK_ITEM',
    });
  });

  it('mọi việc là chăm sóc và chỉ sửa ngày thì đổi hết', async () => {
    const guessed = [water(), water({ eventType: 'weeding', unitId: 'u1' })];
    await apply(guessed, [set('date', 'hôm qua', { item: 1 })], {
      text: 'nhầm, hôm qua mới đúng',
    });
    expect(guessed.map((draft) => draft.payload.occurredAt)).toEqual([
      DAY('2026-12-24'),
      DAY('2026-12-24'),
    ]);
    const all = [water(), water({ eventType: 'weeding', unitId: 'u1' })];
    await apply(all, [set('date', 'hôm qua')], { text: 'nhầm, hôm qua' });
    expect(all.map((draft) => draft.payload.occurredAt)).toEqual([
      DAY('2026-12-24'),
      DAY('2026-12-24'),
    ]);
    const named = await apply(
      [water(), water({ eventType: 'weeding', unitId: 'u1' })],
      [set('date', 'hôm qua')],
      { text: 'tưới là hôm qua' },
    );
    expect(named.result.problems).toEqual([
      { field: 'date', reason: 'ASK_ITEM' },
    ]);
  });

  it('trả lời câu đang hỏi thì vào đúng việc đang thiếu', async () => {
    const drafts = [water(), fert({ productText: 'bón cải' })];
    const { result } = await apply(
      drafts,
      [set('product', 'phân đạm'), set('quantity', 'ba ký')],
      { askedSlot: 'product', options: OPTIONS.fertilizer },
    );
    expect(result.problems).toEqual([]);
    expect(drafts[1]?.payload).toMatchObject({
      productText: 'Phân đạm',
      quantity: '3 kg',
    });
  });
});

describe('ngày và giá trị không đọc chắc', () => {
  it.each([
    ['ngày mai', 'NOT_DONE_YET'],
    ['ngày 30/12', 'NOT_DONE_YET'],
    ['30/12', 'NOT_DONE_YET'],
    ['mốt', 'NOT_DONE_YET'],
    ['tuần tới', 'NOT_DONE_YET'],
    ['thứ hai tuần trước', 'UNREADABLE'],
    ['hôm thứ hai', 'UNREADABLE'],
    ['mùng 3 tháng trước', 'UNREADABLE'],
    ['lúc nãy ấy', 'UNREADABLE'],
  ])('"%s" → %s, ngày cũ còn nguyên', async (said, reason) => {
    const drafts = [spray()];
    const { result, payloads, before } = await apply(drafts, [
      set('date', said),
    ]);
    expect(result).toMatchObject({
      changed: false,
      problems: [{ field: 'date', reason }],
    });
    expect(payloads).toEqual(before.map((draft) => draft.payload));
  });

  it.each([
    ['hôm qua', '2026-12-24'],
    ['bữa kia', '2026-12-23'],
    ['hôm kia lận', '2026-12-23'],
    ['cách đây ba ngày', '2026-12-22'],
    ['ngày hai mươi tháng mười hai', '2026-12-20'],
    ['tuần trước', '2026-12-18'],
  ])('"%s" là %s', (said, day) => {
    expect(readPastDay(said)).toMatchObject({ value: day });
  });

  it('không chọn đại giữa "hai ba cân", không đọc mỗi chiều dài', async () => {
    const amount = await apply([fert()], [set('quantity', 'hai ba cân')]);
    expect(amount.result.changed).toBe(false);
    const area = await apply(planting(), [set('area', 'dài mười mét')]);
    expect(area.result.problems).toEqual([
      { field: 'area', reason: 'UNREADABLE' },
    ]);
  });

  it('ngày của kế hoạch chăm sóc chưa sửa được bằng lời', async () => {
    const { result } = await apply(
      [work('CARE_PLAN', { intent: 'request_care_plan', unitId: 'u1' })],
      [set('date', 'tuần sau')],
    );
    expect(result.problems).toEqual([
      { field: 'date', reason: 'UNSUPPORTED_FIELD' },
    ]);
  });

  it('một ô hỏng không làm mất ô đọc được', async () => {
    const drafts = [fert()];
    const { result } = await apply(drafts, [
      set('product', 'loại gì ấy'),
      set('quantity', 'ba ký'),
    ]);
    expect(result).toMatchObject({
      changed: true,
      problems: [{ field: 'product', reason: 'UNREADABLE' }],
    });
    expect(drafts[0]?.payload).toMatchObject({
      productText: 'Phân NPK',
      quantity: '3 kg',
    });
  });
});

describe('để sau và bỏ việc', () => {
  it('để sau đúng ô đang hỏi', async () => {
    const garden = [farm()];
    await apply(garden, [{ field: 'soil', action: 'DEFER' }], {
      askedSlot: 'soilType',
      text: 'tôi không rõ',
    });
    expect(garden[0]?.fieldProvenance).toContainEqual(
      expect.objectContaining({ path: 'soilType', status: 'deferred' }),
    );
    const picked = [harvest()];
    await apply(picked, [{ field: 'quantity', action: 'DEFER' }], {
      askedSlot: 'harvestQuantity',
      text: 'chưa cân',
    });
    expect(picked[0]?.payload.quantityUnknown).toBe(true);
  });

  it('bỏ đúng việc, trả lại việc đã bỏ', async () => {
    const drafts = [water(), fert()];
    const { result } = await apply(
      drafts,
      [
        { field: 'activity', action: 'DROP', item: 1 },
        set('quantity', 'ba ký', { item: 2 }),
      ],
      { text: 'không có tưới, còn phân thì ba ký' },
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.payload).toMatchObject({
      eventType: 'fertilizing',
      quantity: '3 kg',
    });
    expect(result.dropped[0]?.drafts[0]?.payload.eventType).toBe('watering');
  });
});
