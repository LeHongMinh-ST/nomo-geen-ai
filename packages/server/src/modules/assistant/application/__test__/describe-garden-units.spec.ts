import { describe, expect, it } from 'vitest';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
import {
  describeGarden,
  describeGardenUnits,
} from '../assistant-reply-support.js';

const code = (name: string) =>
  SPECIES_SEED.find((item) => item.name === name)?.code ?? '';
const unit = (speciesLabel: string, more: Record<string, unknown>) => ({
  id: speciesLabel,
  siteId: `site-${speciesLabel}`,
  speciesId: code(speciesLabel),
  speciesLabel,
  status: 'ACTIVE',
  startDate: '2026-12-05T00:00:00.000Z',
  ...more,
});
const snapshot = {
  sites: [
    { id: 'site-Gà', name: 'Chuồng Gà' },
    { id: 'site-Rau muống', name: 'Luống Rau muống' },
  ],
  units: [
    unit('Gà', { stockCount: 50 }),
    unit('Rau muống', { areaM2: 20, startDate: '2026-12-15T00:00:00.000Z' }),
  ],
} as unknown as ContextSnapshot;

describe('describeGardenUnits', () => {
  it.each([
    'nhà tôi đang nuôi mấy con gà',
    'chuồng gà có bao nhiêu con',
    'gà nhà tôi được bao nhiêu ngày rồi',
  ])('trả lời số con và số ngày: %s', (text) => {
    const answer = describeGardenUnits(text, snapshot, '2026-12-25');
    expect(answer).toContain('50 con');
    expect(answer).toContain('nuôi được 20 ngày');
    expect(answer).not.toContain('Rau muống');
  });

  it('kể hết khi hỏi chung và nói rõ khi chưa ghi loài đó', () => {
    const all = describeGardenUnits(
      'tôi trồng những cây gì rồi',
      snapshot,
      '2026-12-25',
    );
    expect(all).not.toContain('Gà');
    expect(all).toContain('Rau muống');
    expect(describeGardenUnits('nhà tôi có những gì', snapshot)).toMatch(
      /Gà.*Rau muống/,
    );
    expect(
      describeGardenUnits('nhà tôi nuôi mấy con vịt', snapshot, '2026-12-25'),
    ).toMatch(/^Hồ sơ chưa ghi/);
    expect(describeGardenUnits('số tài khoản', snapshot)).toBeNull();
  });
});

describe('describeGarden', () => {
  const farm = { areaM2: 500, waterSource: 'Giếng khoan' };
  const withFarm = { ...snapshot, farm } as unknown as ContextSnapshot;

  it('đọc đúng đàn được hỏi', () => {
    const answer = describeGarden(
      'tôi muốn hỏi thông tin về đàn gà của tôi.',
      withFarm,
      '2026-12-25',
    );
    expect(answer.answerKind).toBe('GROUNDED');
    expect(answer.text).toContain('50 con');
    expect(answer.text).not.toContain('Rau muống');
  });

  it('hỏi chung thì kể cả vườn', () => {
    const answer = describeGarden('cho tôi xem thông tin vườn', withFarm);
    expect(answer.answerKind).toBe('GROUNDED');
    expect(answer.text).toMatch(
      /^Hồ sơ đang ghi: Gà.*Rau muống.*500 m².*Giếng/,
    );
  });

  it('chưa ghi con nào thì nói rõ và chỉ cách ghi', () => {
    const empty = { ...withFarm, units: [] } as ContextSnapshot;
    const answer = describeGarden('thông tin về đàn gà của tôi', empty);
    expect(answer.answerKind).toBe('FALLBACK');
    expect(answer.text).toMatch(
      /chưa ghi cây hay con nào.*500 m².*ghi vào hồ sơ/,
    );
  });

  it('không có mục được hỏi thì nói chưa thấy', () => {
    const answer = describeGarden('số tài khoản', withFarm);
    expect(answer.answerKind).toBe('FALLBACK');
    expect(answer.text).toMatch(/^Mình chưa thấy đúng mục bạn hỏi/);
  });
});
