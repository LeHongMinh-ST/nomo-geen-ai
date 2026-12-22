import { describe, expect, it } from 'vitest';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import {
  applyEditReply,
  buildEditDrafts,
  correctEditField,
  type EditDraftInput,
} from '../drafting/capture-edit-draft.js';

function unit(id: string, speciesLabel: string, domain = 'CROP') {
  return {
    id,
    speciesLabel,
    siteId: `site-${id}`,
    domain,
    status: 'ACTIVE',
    site: { id: `site-${id}`, name: `Luống ${speciesLabel}`, type: 'LUONG' },
  };
}

function task(id: string, unitId: string, taskType: string, dueDate: string) {
  return {
    id,
    version: 3,
    title:
      { watering: 'Tưới nước', fertilize: 'Bón phân đợt 1' }[taskType] ?? '',
    taskType,
    dueDate,
    dueTime: null,
    unitId,
    speciesLabel: unitId === 'cai' ? 'Cải ngọt' : 'Rau muống',
  };
}

function input(text: string, over: Partial<EditDraftInput> = {}) {
  return {
    text,
    source: 'user_voice' as const,
    today: '2026-12-22',
    units: [unit('cai', 'Cải ngọt'), unit('muong', 'Rau muống')],
    tasks: [
      task('t1', 'cai', 'watering', '2026-12-22'),
      task('t2', 'muong', 'watering', '2026-12-23'),
      task('t3', 'cai', 'watering', '2026-12-25'),
      task('t4', 'cai', 'fertilize', '2026-12-29'),
    ],
    ...over,
  };
}

describe('bản nháp dời lịch', () => {
  it('remembers the kind of work and the date while asking which unit', () => {
    const drafts = buildEditDrafts(
      'reschedule_care_task',
      input('Dời lịch tưới sang ngày kia'),
    );
    expect(refreshMissingRequired(drafts)).toEqual(['careTask']);
    expect(applyEditReply(drafts, input('Rau muống'))).toBe(true);
    expect(refreshMissingRequired(drafts)).toEqual([]);
    expect(drafts[0]).toMatchObject({
      targetId: 't2',
      baseVersion: 3,
      payload: { currentDueDate: '2026-12-23', dueDate: '2026-12-24' },
    });
    expect(drafts[0]?.payload).not.toHaveProperty('wantedType');
  });

  it('moves the occurrence on the stated day and only that one', () => {
    const [draft] = buildEditDrafts(
      'reschedule_care_task',
      input('Dời lịch tưới cải ngọt từ ngày 25/12 sang 27/12'),
    );
    expect(draft).toMatchObject({
      targetId: 't3',
      payload: { dueDate: '2026-12-27' },
    });
  });

  it('does not move another plant when the named one has no schedule', () => {
    const drafts = buildEditDrafts(
      'reschedule_care_task',
      input('Dời lịch tưới rau muống sang mai', {
        tasks: [task('t1', 'cai', 'watering', '2026-12-22')],
      }),
    );
    expect(refreshMissingRequired(drafts)).toEqual(['careTask']);
  });

  it('does not guess when the named plant is not on the farm', () => {
    const only = {
      units: [unit('cai', 'Cải ngọt')],
      tasks: [task('t1', 'cai', 'watering', '2026-12-22')],
    };
    const missing = (
      intent: 'reschedule_care_task' | 'update_production_unit',
      text: string,
    ) => refreshMissingRequired(buildEditDrafts(intent, input(text, only)));
    expect(
      missing('reschedule_care_task', 'Dời lịch tưới sầu riêng sang mai'),
    ).toEqual(['careTask']);
    expect(
      missing('update_production_unit', 'Sửa số cây sầu riêng thành 45'),
    ).toEqual(['target']);
    expect(
      missing(
        'reschedule_care_task',
        'Dời giúp tôi lịch tưới sang ngày mai nhé',
      ),
    ).toEqual([]);
  });

  it('ignores work reported next to the command', () => {
    const drafts = buildEditDrafts(
      'reschedule_care_task',
      input('Dời lịch tưới cải ngọt sang mai, hôm nay đã bón phân'),
    );
    expect(drafts.map((draft) => draft.targetId)).toEqual(['t1']);
  });

  it('keeps the first move when a second one is asked for', () => {
    const drafts = buildEditDrafts(
      'reschedule_care_task',
      input('Dời lịch tưới cải ngọt sang mai'),
    );
    applyEditReply(drafts, input('Dời bón phân cải ngọt sang 30/12'));
    applyEditReply(drafts, input('Dời lịch tưới cải ngọt sang ngày kia'));
    expect(
      drafts.map((draft) => [draft.targetId, draft.payload.dueDate]),
    ).toEqual([
      ['t1', '2026-12-24'],
      ['t4', '2026-12-30'],
    ]);
  });

  it('asks again instead of accepting a past day', () => {
    const drafts = buildEditDrafts(
      'reschedule_care_task',
      input('Dời lịch tưới cải ngọt sang 20/12/2026'),
    );
    expect(refreshMissingRequired(drafts)).toEqual(['dueDate']);
  });

  it('validates corrections made on the card', () => {
    const [draft] = buildEditDrafts(
      'reschedule_care_task',
      input('Dời lịch tưới cải ngọt sang mai'),
    );
    if (!draft) throw new Error('missing draft');
    const fix = (path: string, value: unknown) =>
      correctEditField(draft, path, value, 'user_text', '2026-12-22');
    fix('dueDate', '30/12/2026');
    expect(draft.payload.dueDate).toBe('2026-12-30');
    expect(() => fix('dueDate', '20/12/2026')).toThrow();
    expect(() => fix('dueDate', 'abc')).toThrow();
    expect(() => fix('title', 'x')).toThrow();
  });
});

describe('bản nháp sửa đơn vị', () => {
  it('fills plants or animals from the domain of the unit', () => {
    const units = [unit('cai', 'Cải ngọt'), unit('ga', 'Gà ta', 'LIVESTOCK')];
    const drafts = buildEditDrafts(
      'update_production_unit',
      input('Sửa số lượng thành 30', { units }),
    );
    expect(refreshMissingRequired(drafts)).toEqual(['target']);
    applyEditReply(drafts, input('Gà ta', { units }));
    expect(refreshMissingRequired(drafts)).toEqual([]);
    expect(drafts[0]).toMatchObject({
      targetId: 'ga',
      payload: { stockCount: 30 },
    });
    expect(drafts[0]?.payload).not.toHaveProperty('plantCount');
  });
});
