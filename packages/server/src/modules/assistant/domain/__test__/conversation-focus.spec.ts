import { describe, expect, it } from 'vitest';
import type { FocusUnit } from '../conversation-focus.js';
import { readFocus, resolveUnit } from '../conversation-focus.js';

const UNITS: FocusUnit[] = [
  {
    id: 'u1',
    siteId: 's1',
    speciesId: 'CROP_CABBAGE_SWEET',
    speciesLabel: 'Cải ngọt',
    catalogStatus: 'VERIFIED',
    variety: null,
    startDate: '2026-12-01',
    status: 'ACTIVE',
    label: 'Cải ngọt - Luống 1',
    siteName: 'Luống 1',
  },
  {
    id: 'u2',
    siteId: 's2',
    speciesId: 'CROP_WATER_SPINACH',
    speciesLabel: 'Rau muống',
    catalogStatus: 'VERIFIED',
    variety: null,
    startDate: '2026-12-01',
    status: 'ACTIVE',
    label: 'Rau muống - Luống 2',
    siteName: 'Luống 2',
  },
];

const focus = { unitId: 'u1', at: new Date().toISOString() };

function resolve(
  understood: string,
  proposed: string | null = null,
  units = UNITS,
  current = focus,
  recentText = '',
) {
  return resolveUnit({
    understood,
    proposed,
    units,
    focus: current,
    recentText,
  });
}

describe('resolveUnit', () => {
  it('câu có tên luống thắng ngữ cảnh', () => {
    expect(resolve('tưới luống rau muống')).toMatchObject({
      id: 'u2',
      source: 'TEXT',
    });
  });

  it('câu "kia" hoặc "còn lại" chọn luống còn lại khi hộ có đúng hai luống', () => {
    expect(resolve('thế luống kia thì sao')).toMatchObject({
      id: 'u2',
      source: 'CONTEXT',
    });
    expect(resolve('còn lại thế nào')).toMatchObject({
      id: 'u2',
      source: 'CONTEXT',
    });
  });

  it('bỏ qua luống đã ngừng hoạt động', () => {
    const inactive = [
      UNITS[0],
      { ...UNITS[1], status: 'HARVESTED' as const },
      {
        ...UNITS[1],
        id: 'u3',
        speciesId: 'CROP_TOMATO',
        speciesLabel: 'Cà chua',
        label: 'Cà chua - Luống 3',
        siteName: 'Luống 3',
      },
    ] as FocusUnit[];
    expect(resolve('tưới rau muống', null, inactive)).toBeNull();
  });

  it('chỉ nhận luống LLM gợi ý nếu đang nói tới hoặc có trong lịch sử', () => {
    expect(resolve('tưới nó đi', 'Rau muống - Luống 2')).toBeNull();
    expect(
      resolve(
        'tưới nó đi',
        'Rau muống - Luống 2',
        UNITS,
        focus,
        'hỏi về rau muống',
      ),
    ).toMatchObject({ id: 'u2', source: 'CONTEXT' });
    expect(resolve('tưới nó đi', 'Cải ngọt - Luống 1')).toMatchObject({
      id: 'u1',
      source: 'CONTEXT',
    });
  });

  it('hộ có đúng một luống thì dùng luống đó', () => {
    expect(resolve('tưới nó đi', null, [UNITS[0] as FocusUnit])).toMatchObject({
      id: 'u1',
      source: 'CONTEXT',
    });
  });

  it('trả null khi có nhiều khả năng', () => {
    expect(resolve('tưới nó đi')).toBeNull();
  });

  it('câu có tên khớp nhiều luống thì hỏi lại', () => {
    const sameSpecies = UNITS.map((unit) => ({
      ...unit,
      speciesLabel: 'Cải ngọt',
    }));
    expect(resolve('tưới cải ngọt', null, sameSpecies)).toBeNull();
  });

  it('đọc focus còn hiệu lực và bỏ sau 6 lượt hoặc 30 phút', () => {
    const now = new Date('2026-12-23T10:00:00.000Z');
    const message = (role: 'USER' | 'ASSISTANT', ageMs = 0, focus = true) => ({
      role,
      content: role,
      createdAt: new Date(now.getTime() - ageMs),
      ...(focus
        ? {
            metadata: {
              focus: {
                unitId: 'u1',
                at: new Date(now.getTime() - ageMs).toISOString(),
              },
            },
          }
        : {}),
    });
    expect(
      readFocus(
        [
          { role: 'USER', content: 'hỏi', createdAt: now },
          message('ASSISTANT', 60_000),
        ] as never,
        now,
      ),
    ).toEqual({
      unitId: 'u1',
      at: new Date(now.getTime() - 60_000).toISOString(),
    });
    expect(
      readFocus([message('ASSISTANT', 31 * 60_000)] as never, now),
    ).toBeNull();
    expect(
      readFocus(
        [
          message('ASSISTANT', 60_000),
          ...Array.from({ length: 6 }, () => message('USER', 1_000, false)),
        ] as never,
        now,
      ),
    ).toBeNull();
  });
});
