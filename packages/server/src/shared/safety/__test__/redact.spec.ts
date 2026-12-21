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

  it('masks introduced and labelled names even without names option', () => {
    const intro = redactPii('Tôi là Nguyễn Thị Lan, số 0912345678');
    expect(intro).not.toContain('Nguyễn Thị Lan');
    expect(intro).not.toContain('0912345678');
    expect(intro).toContain('[name]');
    expect(intro).toContain('[phone]');

    const label = redactPii('Họ tên: Nguyễn Văn A, ở Hà Nội');
    expect(label).not.toContain('Nguyễn Văn A');
    expect(label).toContain('[name]');

    const lower = redactPii('tôi là nguyễn thị lan, cần tư vấn');
    expect(lower).not.toContain('nguyễn thị lan');
    expect(lower).toContain('[name]');

    const mixedLabel = redactPii('Họ và tên: nguyễn văn a, số 0912345678');
    expect(mixedLabel).not.toContain('nguyễn văn a');
    expect(mixedLabel).not.toContain('0912345678');
    expect(mixedLabel).toContain('[name]');
    expect(mixedLabel).toContain('[phone]');
  });

  it('does not over-redact common words, name substrings or literal tokens', () => {
    expect(redactPii('anh muốn hỏi về sâu tơ')).toBe('anh muốn hỏi về sâu tơ');
    expect(redactPii('chị ấy bảo cây bị sâu')).toBe('chị ấy bảo cây bị sâu');
    expect(redactPii('bệnh lây lan trên cải', { names: ['Lan'] })).toBe(
      'bệnh lây lan trên cải',
    );
    expect(redactPii('hoa màu bị sâu', { names: ['Hoa'] })).toBe(
      'hoa màu bị sâu',
    );
    expect(redactPii('cây bị bệnh, xã hội cần biết')).toBe(
      'cây bị bệnh, xã hội cần biết',
    );
    expect(redactPii('anh muốn hỏi về sâu tơ')).toBe('anh muốn hỏi về sâu tơ');
    expect(redactPii('chị ấy bảo cây bị sâu')).toBe('chị ấy bảo cây bị sâu');
    expect(redactPii('__uuid_0__')).toBe('__uuid_0__');
  });

  it('masks addresses whose name starts or ends with a common word', () => {
    expect(
      redactPii('Tôi ở đường Lý Thường Kiệt, phường Bến Nghé, quận 1'),
    ).not.toMatch(/Lý Thường Kiệt|Bến Nghé|quận 1/u);
    expect(redactPii('Tôi ở xã Hội An, huyện Châu Thành')).toBe(
      'Tôi ở [address], [address]',
    );
    expect(redactPii('Tôi ở xã Xuân Hội, huyện Châu Thành')).toBe(
      'Tôi ở [address], [address]',
    );
    expect(redactPii('Tôi ở đường Cần Thơ, quận Ninh Kiều')).toBe(
      'Tôi ở [address], [address]',
    );
    expect(
      redactPii('Sâu tơ trên cải ngọt tại xã Trùng Địa Danh xử lý thế nào?'),
    ).toBe('Sâu tơ trên cải ngọt tại [address] xử lý thế nào?');
  });

  it('masks lowercase names after titles without over-redacting pronouns', () => {
    expect(redactPii('chú hùng hỏi về sâu tơ')).toBe('[name] hỏi về sâu tơ');
    expect(redactPii('chị lan hỏi về bệnh cải')).toBe('[name] hỏi về bệnh cải');
    expect(redactPii('cô giáo hỏi về sâu tơ')).toBe('cô giáo hỏi về sâu tơ');
    expect(redactPii('chú ý nhé')).toBe('chú ý nhé');
    expect(redactPii('chị ơi cho hỏi')).toBe('chị ơi cho hỏi');
  });

  it('matches multi-word household names case-insensitively', () => {
    expect(
      redactPii('chào nguyễn thị lan', { names: ['Nguyễn Thị Lan'] }),
    ).toBe('chào [name]');
    expect(redactPii('chào lan', { names: ['Lan'] })).toBe('chào lan');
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
