import {
  isHarvestReport,
  parseHarvestAmount,
  parseHarvestPurpose,
  parseHarvestQuality,
  saidHarvestFinished,
} from '../harvest-text.js';

describe('harvest text', () => {
  it.each([
    ['hôm nay hái 5 kg cải', 5, 'kg'],
    ['Vừa thu được hai cân rưỡi cà chua', 2.5, 'kg'],
    ['sáng nay cắt 10 bó rau muống', 10, 'bó'],
    ['xuất chuồng 1,5 tạ gà', 150, 'kg'],
    ['nhặt được 12 quả trứng', 12, 'trứng'],
    ['5 lạng ớt', 0.5, 'kg'],
    ['cắt được 3 buồng chuối', 3, 'buồng'],
    ['hái 50 bông hoa cúc', 50, 'bông'],
    ['hôm qua hái 2 luống được 7 kg', 7, 'kg'],
  ])('reads the amount in "%s"', (text, value, unit) => {
    expect(parseHarvestAmount(text)).toMatchObject({ value, unit });
  });

  it('keeps an estimate an estimate', () => {
    expect(parseHarvestAmount('hái khoảng 5 kg cải')?.approx).toBe(true);
    expect(parseHarvestAmount('hái có 5 kg cải')?.approx).toBe(false);
  });

  it.each([
    'hôm nay hái 5 kg cải ngọt',
    'Cà chua hái 5 cân',
    'thu hoach 3kg rau muong',
    'nhặt được 12 quả trứng gà',
    'hái 5 kg sau khi tưới',
  ])('treats "%s" as a harvest already done', (text) => {
    expect(isHarvestReport(text)).toBe(true);
  });

  it.each([
    'chưa hái được 5 kg nào',
    'mai sẽ hái 5 kg cải',
    'bao giờ thu hoạch được 5 kg cải?',
    'bắt được 20 con sâu',
    'mua 5 kg phân',
    'trồng 100 cây cải thu hoạch sau 30 ngày',
    'đã tưới 5 lít nước',
  ])('does not record "%s"', (text) => {
    expect(isHarvestReport(text)).toBe(false);
  });

  it('reads quality and purpose only when they are clear', () => {
    expect(parseHarvestQuality('hái 8 kg, loại rất tốt')).toBe('excellent');
    expect(parseHarvestQuality('rau không được đẹp')).toBe('poor');
    expect(parseHarvestQuality('hái tám cân cải')).toBeUndefined();
    expect(parseHarvestPurpose('để nhà ăn')).toBe('family');
    expect(parseHarvestPurpose('bán 3 kg, còn lại biếu')).toBeUndefined();
  });

  it('knows when nothing is left to look after', () => {
    expect(saidHarvestFinished('hái hết luống cải được 5 kg')).toBe(true);
    expect(saidHarvestFinished('hái 5 kg, chưa hết')).toBe(false);
    expect(saidHarvestFinished('hái xong 5 kg')).toBe(false);
  });
});
