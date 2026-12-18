import { describe, expect, it } from 'vitest';
import { evaluateWeatherImpact } from '../../../weather/domain/weather-impact.js';
import {
  type CareAdjustmentTaskInput,
  suggestCareTaskAdjustments,
} from '../care-weather-adjustments.js';

const NOW = new Date('2026-12-18T03:00:00.000Z');

const TASKS: CareAdjustmentTaskInput[] = [
  {
    taskId: 'task-water',
    planId: 'plan-1',
    unitId: 'unit-leafy',
    title: 'Tưới nước buổi sáng',
    taskType: 'watering',
    dueDate: '2026-12-18',
    dueTime: '07:00',
    status: 'PENDING',
  },
  {
    taskId: 'task-fertilize',
    planId: 'plan-1',
    unitId: 'unit-leafy',
    title: 'Bón phân đợt 1',
    taskType: 'fertilize',
    dueDate: '2026-12-19',
    dueTime: '06:30',
    status: 'PENDING',
  },
  {
    taskId: 'task-spray',
    planId: 'plan-1',
    unitId: 'unit-leafy',
    title: 'Phun phòng sâu bệnh',
    taskType: 'spray',
    dueDate: '2026-12-20',
    dueTime: null,
    status: 'OVERDUE',
  },
  {
    taskId: 'task-check',
    planId: 'plan-1',
    unitId: 'unit-leafy',
    title: 'Kiểm tra cây sau trồng',
    taskType: 'check',
    dueDate: '2026-12-18',
    dueTime: '07:00',
    status: 'PENDING',
  },
  {
    taskId: 'task-done',
    planId: 'plan-1',
    unitId: 'unit-leafy',
    title: 'Việc đã xong',
    taskType: 'watering',
    dueDate: '2026-12-17',
    dueTime: null,
    status: 'DONE',
  },
  {
    taskId: 'task-other-unit',
    planId: 'plan-1',
    unitId: 'unit-livestock',
    title: 'Cho gà ăn',
    taskType: 'feed',
    dueDate: '2026-12-18',
    dueTime: null,
    status: 'PENDING',
  },
];

describe('care weather adjustments', () => {
  it('suggests delay/skip/content changes for heavy rain without mutating tasks', () => {
    const snapshot = JSON.stringify(TASKS);
    const impact = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'HEAVY_RAIN', severity: 'WARNING' }],
      units: [
        {
          id: 'unit-leafy',
          domain: 'CROP',
          speciesId: 'CROP_CABBAGE_SWEET',
          speciesLabel: 'Cải ngọt',
          status: 'ACTIVE',
        },
        {
          id: 'unit-livestock',
          domain: 'LIVESTOCK',
          speciesLabel: 'Gà',
          status: 'ACTIVE',
        },
      ],
    });
    const suggestions = suggestCareTaskAdjustments(TASKS, impact.impacts);
    expect(suggestions.map((item) => item.taskId)).toEqual([
      'task-water',
      'task-fertilize',
      'task-spray',
      'task-check',
      'task-other-unit',
    ]);
    expect(
      suggestions.find((item) => item.taskId === 'task-water'),
    ).toMatchObject({
      action: 'SKIP',
      impactCode: 'HEAVY_RAIN.CROP.LEAFY',
      impactSeverity: 'WARNING',
      signal: 'HEAVY_RAIN',
      policyVersion: 'weather-impact.v1',
      proposalOnly: true,
      dueTime: '07:00',
    });
    expect(
      suggestions.find((item) => item.taskId === 'task-fertilize')?.action,
    ).toBe('DELAY');
    expect(
      suggestions.find((item) => item.taskId === 'task-spray'),
    ).toMatchObject({ action: 'DELAY', dueTime: null });
    expect(
      suggestions.find((item) => item.taskId === 'task-check')?.action,
    ).toBe('ADJUST_CONTENT');
    expect(
      suggestions.find((item) => item.taskId === 'task-other-unit'),
    ).toMatchObject({
      action: 'ADJUST_CONTENT',
      impactCode: 'HEAVY_RAIN.LIVESTOCK',
    });
    expect(suggestions.some((item) => item.taskId === 'task-done')).toBe(false);
    expect(suggestions[0]?.recommendation).toMatch(/Che phủ luống/);
    expect(JSON.stringify(TASKS)).toBe(snapshot);
  });

  it('prefers higher severity and unit-specific impacts for multi-signal weather', () => {
    const impact = evaluateWeatherImpact({
      now: NOW,
      alerts: [
        { type: 'HEAT', severity: 'WATCH' },
        { type: 'STORM', severity: 'SEVERE' },
      ],
      units: [
        {
          id: 'unit-leafy',
          domain: 'CROP',
          speciesId: 'CROP_CABBAGE_SWEET',
          speciesLabel: 'Cải ngọt',
          status: 'ACTIVE',
        },
      ],
    });
    const suggestions = suggestCareTaskAdjustments(
      [
        {
          taskId: 'task-water',
          planId: 'plan-1',
          unitId: 'unit-leafy',
          title: 'Tưới nước',
          taskType: 'watering',
          dueDate: '2026-12-18',
          status: 'PENDING',
        },
      ],
      impact.impacts,
    );
    expect(suggestions[0]).toMatchObject({
      action: 'DELAY',
      impactCode: 'STORM.CROP.LEAFY',
      impactSeverity: 'SEVERE',
      signal: 'STORM',
    });
  });

  it('suggests content adjustment for heat watering and delay for cold planting', () => {
    const heat = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'HEAT', severity: 'WARNING' }],
      units: [],
    });
    const heatSuggestions = suggestCareTaskAdjustments(
      [
        {
          taskId: 'task-water',
          planId: 'plan-1',
          unitId: 'unit-1',
          title: 'Tưới nước',
          taskType: 'watering',
          dueDate: '2026-12-18',
          status: 'PENDING',
        },
        {
          taskId: 'task-harvest',
          planId: 'plan-1',
          unitId: 'unit-1',
          title: 'Thu hoạch',
          taskType: 'harvest',
          dueDate: '2026-12-18',
          status: 'PENDING',
        },
      ],
      heat.impacts,
    );
    expect(heatSuggestions.map((item) => item.action)).toEqual([
      'ADJUST_CONTENT',
      'ADJUST_CONTENT',
    ]);

    const cold = evaluateWeatherImpact({
      now: NOW,
      alerts: [{ type: 'COLD', severity: 'WARNING' }],
      units: [],
    });
    const coldSuggestions = suggestCareTaskAdjustments(
      [
        {
          taskId: 'task-plant',
          planId: 'plan-1',
          unitId: 'unit-1',
          title: 'Trồng cây con',
          taskType: 'planting',
          dueDate: '2026-12-18',
          status: 'PENDING',
        },
        {
          taskId: 'task-harvest',
          planId: 'plan-1',
          unitId: 'unit-1',
          title: 'Thu hoạch',
          taskType: 'harvest',
          dueDate: '2026-12-18',
          status: 'PENDING',
        },
      ],
      cold.impacts,
    );
    expect(coldSuggestions.map((item) => item.taskId)).toEqual(['task-plant']);
    expect(coldSuggestions[0]?.action).toBe('DELAY');
  });

  it('returns no suggestions when there are no impacts', () => {
    expect(suggestCareTaskAdjustments(TASKS, [])).toEqual([]);
  });
});
