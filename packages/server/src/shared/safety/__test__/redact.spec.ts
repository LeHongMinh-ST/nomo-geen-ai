import { describe, expect, it } from 'vitest';
import { redactHouseholdForLog, redactPii } from '../redact.js';

describe('PII redaction (P5.2)', () => {
  it('masks phone, email and long identifiers in logs', () => {
    const output = redactPii(
      'Liên hệ 0912345678 / lan@example.com mã 123456789',
    );
    expect(output).not.toContain('0912345678');
    expect(output).not.toContain('lan@example.com');
    expect(output).not.toContain('123456789');
    expect(output).toContain('[phone]');
    expect(output).toContain('[email]');
  });

  it('masks names, detailed addresses and sensitive-group content', () => {
    const output = redactPii(
      'Tôi là Nguyễn Thị Lan, ở Số 12 ngõ 34 đường Nguyễn Trãi, phường Thanh Xuân Trung, quận Thanh Xuân. Nhà có trẻ nhỏ và người cao tuổi.',
      { names: ['Nguyễn Thị Lan', 'Hộ nhà Lan'] },
    );
    expect(output).not.toContain('Nguyễn Thị Lan');
    expect(output).not.toContain('Nguyễn Trãi');
    expect(output).not.toContain('Thanh Xuân');
    expect(output).not.toContain('trẻ nhỏ');
    expect(output).not.toContain('người cao tuổi');
    expect(output).not.toContain('Số 12');
    expect(output).toContain('[name]');
    expect(output).toContain('[address]');
    expect(output).toContain('[sensitive_group]');
  });

  it('keeps UUIDs and generic location questions intact', () => {
    const id = '01900000-0000-7000-8000-000000000001';
    expect(redactPii(id)).toBe(id);
    expect(redactPii('req-01900000-0000-7000-8000-000000000001')).toBe(
      `req-${id}`,
    );
    expect(redactPii('Bạn ở tỉnh/thành và xã/phường nào?')).toBe(
      'Bạn ở tỉnh/thành và xã/phường nào?',
    );
  });

  it('masks titles and unaccented sensitive-group variants', () => {
    const output = redactPii(
      'Chú Hùng hỏi có tre nho va phu nu mang thai khong',
    );
    expect(output).not.toContain('Hùng');
    expect(output).not.toContain('tre nho');
    expect(output).not.toContain('phu nu mang thai');
  });

  it('logs only non-sensitive household summary, never groups or full name', () => {
    const summary = redactHouseholdForLog({
      displayName: 'Nguyễn Thị Lan',
      provinceCode: '01',
      communeCode: '00004',
      sensitiveGroups: ['children', 'elderly'],
    });
    expect(summary).toEqual({
      hasDisplayName: true,
      location: '00004/01',
      sensitiveGroupCount: 2,
    });
    expect(JSON.stringify(summary)).not.toContain('Nguyễn');
    expect(JSON.stringify(summary)).not.toContain('children');
  });
});
