import { describe, expect, it } from 'vitest';
import { checkHeard, checkQuote, supportedBy } from '../heard-evidence.js';

const VOCABULARY = [
  'cải ngọt',
  'tưới',
  'dời',
  'rau muống',
  'cá rô phi',
  'cải bẹ xanh',
  'bón phân',
  'phun thuốc',
];

function check(
  transcript: string,
  heard: string,
  corrections: Array<{ from: string; to: string }>,
  mayCorrect = true,
) {
  return checkHeard(
    transcript,
    { heard, corrections },
    {
      vocabulary: VOCABULARY,
      mayCorrect,
    },
  );
}

describe('checkHeard', () => {
  it.each([
    ['hôm nay tưới rau muống và cải ngọt', 'hôm nay tưới cải ngọt', true],
    ['tưới rau muống, cải ngọt và cà chua', 'tưới cà chua', true],
    ['tưới rau muống, cải ngọt và cà chua', 'tưới cải ngọt', true],
    ['tưới rau muống và chưa tưới cải ngọt', 'tưới cải ngọt', true],
    ['chưa tưới rau muống và cải ngọt', 'tưới cải ngọt', false],
    ['tưới rau muống và bón phân cải ngọt', 'tưới cải ngọt', false],
    ['tưới rau muống và mai cải ngọt', 'tưới cải ngọt', false],
    ['hôm nay tưới rau muống', 'hôm nay tưới cải ngọt', false],
  ])('quote with other beds left out: %s / %s', (transcript, heard, ok) => {
    expect(
      checkHeard(
        transcript,
        { heard, corrections: [] },
        { vocabulary: [], mayCorrect: true },
      ).ok,
    ).toBe(ok);
  });

  it.each([
    ['luống cải ngon', 'luống cải ngọt', { from: 'cải ngon', to: 'cải ngọt' }],
    [
      'cười luống rau muống',
      'tưới luống rau muống',
      { from: 'cười', to: 'tưới' },
    ],
    ['rời lịch tưới mai', 'dời lịch tưới mai', { from: 'rời', to: 'dời' }],
    [
      'Giao muống hôm nay',
      'rau muống hôm nay',
      { from: 'Giao muống', to: 'rau muống' },
    ],
    ['cá dô phi', 'cá rô phi', { from: 'cá dô phi', to: 'cá rô phi' }],
  ])('nhận cặp sửa đã đo: %s', (transcript, understood, correction) => {
    const result = check(transcript, transcript, [correction]);
    expect(result.ok).toBe(true);
    expect(result.corrections).toEqual([correction]);
    expect(result.understood).toBe(understood);
  });

  it('loại cặp sửa khác xa hoặc ngoài từ vựng', () => {
    const far = check('ba xào trồng núa', 'ba xào', [
      { from: 'ba xào', to: 'cải bẹ xanh' },
    ]);
    expect(far.corrections).toEqual([]);
    expect(far.understood).toBe('ba xào trồng núa');
    const outside = check('ba xào', 'ba xào', [
      { from: 'ba xào', to: 'cà chua bi' },
    ]);
    expect(outside.corrections).toEqual([]);
  });

  it('loại cặp sửa chạm số, đơn vị, thời gian, phủ định hoặc tên thuốc', () => {
    for (const correction of [
      { from: 'năm', to: 'nửa' },
      { from: 'kg', to: 'cây' },
      { from: 'mai', to: 'tưới' },
      { from: 'không', to: 'tưới' },
      { from: 'a ba gờ rin', to: 'thuốc sâu' },
    ]) {
      const result = check('năm kg mai không a ba gờ rin', correction.from, [
        correction,
      ]);
      expect(result.corrections).toEqual([]);
    }
  });

  it('không sửa câu gõ phím', () => {
    const result = check(
      'luống cải ngon',
      'luống cải ngon',
      [{ from: 'cải ngon', to: 'cải ngọt' }],
      false,
    );
    expect(result.corrections).toEqual([]);
    expect(result.understood).toBe('luống cải ngon');
  });

  it('bỏ lời gọi khi heard không có trong câu gốc', () => {
    const result = check('tưới rau muống', 'phun thuốc', [
      { from: 'phun thuốc', to: 'phun thuốc' },
    ]);
    expect(result.ok).toBe(false);
  });

  it('không coi việc đã làm là chưa làm khi câu có hai vế', () => {
    const result = check('tưới rồi, mai bón', 'tưới rồi', []);
    expect(result.notDone).toBe(false);
    const planned = check('tưới rồi, mai bón', 'mai bón', []);
    expect(planned.notDone).toBe(true);
  });

  it('đánh dấu câu phủ định là chưa làm', () => {
    expect(check('không tưới rau muống', 'không tưới', []).notDone).toBe(true);
  });
});

describe('supportedBy', () => {
  it('chỉ nhận giá trị có trong câu đã hiểu', () => {
    expect(supportedBy('luống cải ngọt hôm qua', 'cải ngọt')).toBe('cải ngọt');
    expect(supportedBy('luống cải ngọt hôm qua', 'cà chua')).toBeNull();
    expect(supportedBy('luống cải ngọt', null)).toBeNull();
  });
});

describe('checkQuote', () => {
  it.each([
    ['tôi bón năm cân', 'năm cân', 'quantity', null],
    ['bốn năm cân', 'năm cân', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['mười hai kg', 'hai kg', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['mười hai kg', 'mười hai kg', 'quantity', null],
    ['bón 1,5 kg', '5 kg', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['bón 1,5 kg', '1,5 kg', 'quantity', null],
    ['một phẩy năm cân', 'một phẩy năm cân', 'quantity', null],
    ['một phẩy năm cân', 'năm cân', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['bốn ký rưỡi', 'bốn ký', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['bốn ký rưỡi', 'bốn ký rưỡi', 'quantity', null],
    ['không phải năm cân đâu', 'năm cân', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['bảy cân chứ không phải năm', 'bảy cân', 'quantity', null],
    ['bảy cân chứ không phải năm', 'năm', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['à không phải, ba mươi con', 'ba mươi con', 'count', null],
    ['À không phải ba mươi con', 'ba mươi con', 'count', null],
    ['đâu có phải năm, tám ký lận', 'tám ký', 'quantity', null],
    ['đâu có phải năm, tám ký lận', 'năm', 'quantity', 'AMBIGUOUS_QUOTE'],
    ['hôm nay chứ có phải hôm qua đâu', 'hôm nay', 'date', null],
    ['hôm nay chứ có phải hôm qua đâu', 'hôm qua', 'date', 'AMBIGUOUS_QUOTE'],
    ['tôi làm cỏ chứ có tưới đâu', 'tưới', 'activity', 'AMBIGUOUS_QUOTE'],
    ['tôi làm cỏ chứ có tưới đâu', 'làm cỏ', 'activity', null],
    ['chuồng bốn mét nhân năm mét', 'bốn mét nhân năm mét', 'area', null],
    [
      'hai mươi con chuồng mười mét',
      'hai mươi con chuồng mười mét',
      'count',
      'AMBIGUOUS_QUOTE',
    ],
    ['phân đạm', 'phân chuồng', 'product', 'NOT_HEARD'],
  ] as const)('"%s" trích "%s" cho %s → %s', (text, said, field, expected) => {
    expect(checkQuote(text, said, field)).toBe(expected);
  });
});
