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
