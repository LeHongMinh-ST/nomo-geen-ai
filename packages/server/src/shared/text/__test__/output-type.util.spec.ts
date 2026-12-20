import { describe, expect, it } from 'vitest';
import { inferOutputTypeFromText } from '../output-type.util.js';

describe('inferOutputTypeFromText', () => {
  it('distinguishes cà vegetables from cá fish', () => {
    expect(inferOutputTypeFromText('Hôm qua phun cho cà chua')).toBe('PRODUCE');
    expect(inferOutputTypeFromText('Hôm qua phun cho cà rốt')).toBe('PRODUCE');
    expect(inferOutputTypeFromText('Hôm qua phun cho cà tím')).toBe('PRODUCE');
    expect(inferOutputTypeFromText('hom qua phun cho ca chua')).toBe('PRODUCE');
    expect(inferOutputTypeFromText('hom qua phun cho ca rot')).toBe('PRODUCE');
    expect(inferOutputTypeFromText('ao nuôi cá')).toBe('AQUA');
    expect(inferOutputTypeFromText('nuôi cá ao')).toBe('AQUA');
    expect(inferOutputTypeFromText('thủy sản')).toBe('AQUA');
  });

  it('infers other output types', () => {
    expect(inferOutputTypeFromText('gà đẻ trứng')).toBe('EGG');
    expect(inferOutputTypeFromText('đàn lấy sữa')).toBe('MILK');
    expect(inferOutputTypeFromText('lợn xuất chuồng')).toBe('MEAT');
    expect(inferOutputTypeFromText('trồng rau')).toBe('PRODUCE');
  });
});
