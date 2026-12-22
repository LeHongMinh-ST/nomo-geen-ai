import { describe, expect, it } from 'vitest';
import { matchCareUnitByText } from '../../../../shared/text/unit-match.js';
import {
  addDaysToDateString,
  dateStringToUtcDate,
  isValidDateString,
  isValidTimeString,
  toVietnamDateString,
  utcDateToDateString,
} from '../../../../shared/time/vietnam-time.js';
import {
  defaultPriority,
  shouldCreateNotification,
} from '../../../notifications/domain/notification.js';
import { parseDailyForecast } from '../../application/care-forecast.js';
import {
  isWithinQuietHours,
  toVietnamTimeString,
  vietnamDayRangeUtc,
} from '../../application/care-reminder-time.js';
import {
  careTaskActions,
  eventTypeForCareTask,
  generateCareTasks,
  parseCareTemplateScope,
  parseCareTemplateStages,
  templateScopeMatchesLocation,
  templateScopeMatchesUnit,
} from '../care-planning.js';
import { SEED_CARE_TEMPLATES } from '../care-template-seed.js';

describe('Vietnam time helpers', () => {
  it('formats business dates and times in Asia/Ho_Chi_Minh', () => {
    const eveningUtc = new Date('2026-12-18T18:30:00.000Z');
    expect(toVietnamDateString(eveningUtc)).toBe('2026-12-19');
    expect(toVietnamTimeString(eveningUtc)).toBe('01:30');
    expect(addDaysToDateString('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateString('2026-03-01', -1)).toBe('2026-02-28');
    expect(utcDateToDateString(dateStringToUtcDate('2026-12-19'))).toBe(
      '2026-12-19',
    );
    expect(isValidDateString('2026-02-29')).toBe(false);
    expect(isValidDateString('2026-12-19')).toBe(true);
    expect(isValidTimeString('07:00')).toBe(true);
    expect(isValidTimeString('24:00')).toBe(false);
  });

  it('computes the Vietnam business day UTC window', () => {
    const range = vietnamDayRangeUtc('2026-12-19');
    expect(range.start.toISOString()).toBe('2026-12-18T17:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-19T17:00:00.000Z');
  });

  it('evaluates quiet hours including windows crossing midnight', () => {
    const tenAmVn = new Date('2026-12-18T03:00:00.000Z');
    const elevenPmVn = new Date('2026-12-18T16:00:00.000Z');
    const sixAmVn = new Date('2026-12-18T23:00:00.000Z');
    expect(isWithinQuietHours(tenAmVn, '09:00', '11:00')).toBe(true);
    expect(isWithinQuietHours(tenAmVn, '22:00', '06:00')).toBe(false);
    expect(isWithinQuietHours(elevenPmVn, '22:00', '06:00')).toBe(true);
    expect(isWithinQuietHours(sixAmVn, '22:00', '06:00')).toBe(false);
    expect(isWithinQuietHours(tenAmVn, null, null)).toBe(false);
    expect(isWithinQuietHours(tenAmVn, '10:00', '10:00')).toBe(false);
  });
});

describe('CarePlanning domain', () => {
  it('seeds APPROVED templates for all three domains with safety-required tasks', () => {
    expect(SEED_CARE_TEMPLATES).toHaveLength(4);
    const codes = SEED_CARE_TEMPLATES.map((template) => template.code).sort();
    expect(codes).toEqual([
      'care.ca-nuoc-ngot.v1',
      'care.ga-thit.v1',
      'care.rau-cai.v1',
      'care.rau-muong.v1',
    ]);
    for (const template of SEED_CARE_TEMPLATES) {
      expect(template.status).toBe('APPROVED');
      expect(['CROP', 'LIVESTOCK', 'AQUA']).toContain(template.domain);
      const tasks = template.stages.flatMap((stage) => stage.tasks);
      expect(tasks.length).toBeGreaterThan(0);
      expect(tasks.some((task) => task.safetyRequired)).toBe(true);
      if (template.domain === 'CROP') {
        expect(tasks.some((task) => task.taskType === 'planting')).toBe(true);
        expect(tasks.some((task) => task.taskType === 'watering')).toBe(true);
        expect(tasks.some((task) => task.taskType === 'check')).toBe(true);
        expect(
          tasks
            .filter((task) =>
              ['fertilize', 'spray', 'harvest'].includes(task.taskType),
            )
            .every((task) => task.safetyRequired),
        ).toBe(true);
      }
    }
  });

  it('matches template scope by species, province and season', () => {
    const cabbage = SEED_CARE_TEMPLATES[0];
    if (!cabbage) throw new Error('missing template');
    const scope = parseCareTemplateScope(cabbage.scope);
    expect(
      templateScopeMatchesUnit(
        { name: cabbage.name, code: cabbage.code, scope },
        { speciesId: 'CROP_CABBAGE_SWEET', speciesLabel: 'Cải ngọt' },
      ),
    ).toBe(true);
    expect(
      templateScopeMatchesUnit(
        { name: cabbage.name, code: cabbage.code, scope },
        { speciesId: 'CROP_UNKNOWN', speciesLabel: 'Cây khác' },
      ),
    ).toBe(false);
    expect(
      templateScopeMatchesLocation(
        { ...scope, regionCodes: ['01'], seasons: ['mua_mua'] },
        { provinceCode: '01', month: 6 },
      ),
    ).toBe(true);
    expect(
      templateScopeMatchesLocation(
        { ...scope, regionCodes: ['01'] },
        { provinceCode: '79', month: 6 },
      ),
    ).toBe(false);
    expect(
      templateScopeMatchesLocation(
        { ...scope, seasons: ['mua_mua'] },
        { provinceCode: '01', month: 12 },
      ),
    ).toBe(false);
  });

  it('generates deterministic tasks, keeps safety flags and weather note', () => {
    const template = SEED_CARE_TEMPLATES[0];
    if (!template) throw new Error('missing template');
    const stages = parseCareTemplateStages(template.stages);
    const forecast = parseDailyForecast([
      { time: '2026-12-10', precipitation_sum: 25 },
      { time: '2026-12-11', precipitation_sum: 4 },
    ]);
    const first = generateCareTasks({
      stages,
      startDate: '2026-12-10',
      existingPlantingOnStart: false,
      forecast,
    });
    const second = generateCareTasks({
      stages,
      startDate: '2026-12-10',
      existingPlantingOnStart: false,
      forecast,
    });
    expect(first).toEqual(second);
    expect(first.tasks).toHaveLength(12);
    expect(
      first.tasks.map(({ title, stage, dueDate }) => ({
        title,
        stage,
        dueDate,
      })),
    ).toEqual(
      expect.arrayContaining([
        {
          title: 'Kiểm tra độ ẩm đất',
          stage: 'Nảy mầm',
          dueDate: '2026-12-13',
        },
        {
          title: 'Kiểm tra nảy mầm',
          stage: 'Nảy mầm',
          dueDate: '2026-12-17',
        },
      ]),
    );
    expect(
      first.tasks
        .filter((task) => task.safetyRequired)
        .map((t) => t.taskType)
        .sort(),
    ).toEqual(['fertilize', 'harvest', 'spray']);
    const planting = first.tasks.find((task) => task.taskType === 'planting');
    expect(planting?.dueDate).toBe('2026-12-10');
    const wateringDay0 = first.tasks.find(
      (task) => task.taskType === 'watering' && task.dueDate === '2026-12-10',
    );
    expect(wateringDay0?.instructions).toContain('25 mm');
    expect(first.warnings).toHaveLength(1);
    expect(first.warnings[0]).toContain('2026-12-10');

    const withoutPlanting = generateCareTasks({
      stages,
      startDate: '2026-12-10',
      existingPlantingOnStart: true,
      forecast,
    });
    expect(withoutPlanting.tasks).toHaveLength(11);
    expect(
      withoutPlanting.tasks.some((task) => task.taskType === 'planting'),
    ).toBe(false);
    expect(
      withoutPlanting.tasks.some(
        (task) => task.taskType === 'watering' && task.dueDate === '2026-12-10',
      ),
    ).toBe(true);
  });

  it('maps care task actions and EventLog types', () => {
    expect(careTaskActions('PENDING', false)).toMatchObject({
      action: 'COMPLETE',
      canComplete: true,
      canSkip: true,
      canReschedule: true,
      safetyFlowRequired: false,
      safetyFlowIntent: null,
    });
    expect(careTaskActions('OVERDUE', true)).toMatchObject({
      action: 'SAFETY_FLOW',
      canComplete: false,
      canSkip: true,
      canReschedule: true,
      safetyFlowRequired: true,
      safetyFlowIntent: 'record_input_application',
    });
    expect(careTaskActions('DONE', false)).toMatchObject({
      action: 'NONE',
      canComplete: false,
      canSkip: false,
      canReschedule: false,
    });
    expect(eventTypeForCareTask('watering')).toBe('WATERING');
    expect(eventTypeForCareTask('planting')).toBe('PLANTING');
    expect(eventTypeForCareTask('check')).toBe('OBSERVATION');
    expect(eventTypeForCareTask('harvest')).toBe('HARVEST');
    expect(eventTypeForCareTask('feeding')).toBe('FEEDING');
    expect(eventTypeForCareTask('vaccination')).toBe('VACCINATION');
    expect(eventTypeForCareTask('weighing')).toBe('WEIGHING');
    expect(eventTypeForCareTask('egg_collection')).toBe('EGG_COLLECTION');
    expect(eventTypeForCareTask('water_quality_check')).toBe(
      'WATER_QUALITY_CHECK',
    );
  });
});

describe('Care notification policies', () => {
  it('ranks SAFETY_ALERT above normal CARE_REMINDER and respects preferences', () => {
    expect(defaultPriority('CARE_REMINDER')).toBe('NORMAL');
    expect(defaultPriority('SAFETY_ALERT')).toBe('HIGH');
    expect(defaultPriority('SAFETY_ALERT', 'SEVERE')).toBe('URGENT');
    const base = {
      notifyWeather: true,
      notifyDiagnosis: true,
      notifyCapture: true,
    };
    expect(
      shouldCreateNotification({
        category: 'CARE_REMINDER',
        priority: 'NORMAL',
        preferences: { ...base, notifyReminder: true },
      }),
    ).toBe(true);
    expect(
      shouldCreateNotification({
        category: 'CARE_REMINDER',
        priority: 'NORMAL',
        preferences: { ...base, notifyReminder: false },
      }),
    ).toBe(false);
    expect(
      shouldCreateNotification({
        category: 'SAFETY_ALERT',
        priority: 'HIGH',
        preferences: { ...base, notifyReminder: false },
      }),
    ).toBe(true);
  });
});

describe('Care unit text matching', () => {
  const units = [
    {
      id: 'u1',
      speciesLabel: 'Cải ngọt',
      site: { name: 'Luống Hộ A' },
    },
    {
      id: 'u2',
      speciesLabel: 'Cải ngọt',
      site: { name: 'Luống Hộ A 2' },
    },
  ];

  it('picks the exact longer option/site instead of its prefix unit', () => {
    expect(matchCareUnitByText(units, 'Cải ngọt - Luống Hộ A 2')?.id).toBe(
      'u2',
    );
    expect(matchCareUnitByText(units, 'Luống Hộ A 2')?.id).toBe('u2');
    expect(matchCareUnitByText(units, 'Cải ngọt - Luống Hộ A')?.id).toBe('u1');
    expect(matchCareUnitByText(units, 'Luống Hộ A')?.id).toBe('u1');
  });

  it('rejects numeric continuations that only prefix-match a site', () => {
    expect(matchCareUnitByText(units, 'Cải ngọt - Luống Hộ A 20')).toBeNull();
    expect(matchCareUnitByText(units, 'Luống Hộ A 20')).toBeNull();
    expect(matchCareUnitByText(units, 'Cải ngọt')).toBeNull();
  });

  it('matches a full option label embedded in a clarification sentence', () => {
    expect(
      matchCareUnitByText(
        units,
        'Lập kế hoạch chăm sóc cho Cải ngọt - Luống Hộ A 2',
      )?.id,
    ).toBe('u2');
  });

  it('matches a unique species label inside natural text', () => {
    const mixed = [
      ...units,
      {
        id: 'chili',
        speciesLabel: 'Ớt',
        site: { name: 'Luống Hộ A' },
      },
    ];
    expect(matchCareUnitByText(mixed, 'Lập kế hoạch chăm sóc cho ớt')?.id).toBe(
      'chili',
    );
  });
});
