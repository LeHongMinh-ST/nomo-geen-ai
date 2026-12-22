import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import type { OpenCareTask } from '../../../care-planning/application/care-planning.service.js';
import {
  applyCareTaskChoice,
  careTaskLinkOptions,
  linkCareTasks,
} from '../capture-care-task-link.js';

const today = '2026-12-22';
const task = (id: string, dueDate: string, extra = {}): OpenCareTask => ({
  id,
  version: 1,
  title: 'Tưới',
  taskType: 'watering',
  dueDate,
  dueTime: null,
  unitId: 'u1',
  speciesLabel: 'Cải ngọt',
  ...extra,
});
const watered = (): CaptureDraftInput => ({
  operation: 'CREATE',
  entityType: 'EVENT_LOG',
  payload: {
    intent: 'log_care_event',
    eventType: 'watering',
    unitId: 'u1',
    occurredAt: '2026-12-22T03:00:00.000Z',
  },
  fieldProvenance: [],
  missingRequired: [],
  missingRecommended: [],
  warnings: [],
  status: 'DRAFT',
});

describe('linkCareTasks', () => {
  it('ties the entry to the one task due, never to other crops or later days', () => {
    const draft = watered();
    linkCareTasks(
      [draft],
      [
        task('due', today),
        task('later', '2026-12-25'),
        task('other-crop', today, { unitId: 'u2' }),
        task('other-work', today, { taskType: 'weeding' }),
      ],
    );
    expect(draft.payload.careTaskIds).toEqual(['due']);
    expect(draft.payload.careTaskOptions).toBeUndefined();
  });

  it('asks when several are open and understands the answer', () => {
    const tasks = [
      task('a', '2026-12-20'),
      task('b', '2026-12-21'),
      task('c', today),
    ];
    for (const [answer, expected] of [
      ['hôm nay', ['c']],
      ['hôm qua', ['b']],
      ['ngày 20/12', ['a']],
      ['cả ba việc', ['a', 'b', 'c']],
      ['chỉ ghi nhật ký', []],
      ['b', ['b']],
    ] as const) {
      const draft = watered();
      linkCareTasks([draft], tasks);
      expect(careTaskLinkOptions([draft], today)).toHaveLength(5);
      expect(applyCareTaskChoice([draft], answer, today)).toBe(true);
      linkCareTasks([draft], tasks);
      expect(draft.payload.careTaskIds).toEqual(expected);
      expect(draft.payload.careTaskOptions).toBeUndefined();
    }
  });

  it('does not take an unrelated answer for a choice', () => {
    const draft = watered();
    linkCareTasks([draft], [task('a', '2026-12-20'), task('c', today)]);
    expect(applyCareTaskChoice([draft], 'ừ', today)).toBe(false);
  });

  it('gives two entries two different tasks', () => {
    const first = watered();
    const second = watered();
    linkCareTasks([first, second], [task('a', today)]);
    expect(first.payload.careTaskIds).toEqual(['a']);
    expect(second.payload.careTaskIds).toBeUndefined();
  });

  it('ends a harvest task picked up to a week early, not a month early', () => {
    const draft = watered();
    Object.assign(draft.payload, {
      intent: 'record_harvest',
      eventType: 'harvest',
    });
    linkCareTasks([draft], [task('h', '2026-12-29', { taskType: 'harvest' })]);
    expect(draft.payload.careTaskIds).toEqual(['h']);
    linkCareTasks([draft], [task('h', '2027-01-21', { taskType: 'harvest' })]);
    expect(draft.payload.careTaskIds).toBeUndefined();
  });
});
