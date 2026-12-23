import { readFileSync } from 'node:fs';
import type { ProductionDomain } from '@prisma/client';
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
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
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
  careTemplateMatchesUnit,
  eventTypeForCareTask,
  generateCareTasks,
  generateCareTasksForTemplate,
  isBasicCareTemplate,
  parseCareTemplateScope,
  parseCareTemplateStages,
  templateScopeMatchesLocation,
  templateScopeMatchesUnit,
} from '../care-planning.js';
import { SEED_CARE_TEMPLATES } from '../care-template-seed.js';

const NORTH_SPECIES: Array<{
  code: string;
  name: string;
  aliases: string[];
  domain: ProductionDomain;
}> = JSON.parse(
  readFileSync(
    new URL(
      '../../../../../prisma/seed-data/north-vietnam/species.json',
      import.meta.url,
    ),
    'utf8',
  ),
).species;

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
    for (const template of SEED_CARE_TEMPLATES) {
      expect(template.status).toBe('APPROVED');
      expect(['CROP', 'LIVESTOCK', 'AQUA']).toContain(template.domain);
      const tasks = template.stages.flatMap((stage) => stage.tasks);
      expect(tasks.length).toBeGreaterThan(0);
      // The basic round names nothing that needs a dose or a waiting time.
      expect(tasks.some((task) => task.safetyRequired)).toBe(
        !isBasicCareTemplate(template),
      );
      if (template.domain === 'CROP') {
        expect(tasks.some((task) => task.taskType === 'planting')).toBe(
          !isBasicCareTemplate(template),
        );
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
    expect(first.tasks).toHaveLength(32);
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
    ).toEqual(['fertilize', 'fertilize', 'harvest']);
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
    expect(withoutPlanting.tasks).toHaveLength(31);
    expect(
      withoutPlanting.tasks.some((task) => task.taskType === 'planting'),
    ).toBe(false);
    expect(
      withoutPlanting.tasks.some(
        (task) => task.taskType === 'watering' && task.dueDate === '2026-12-10',
      ),
    ).toBe(true);
  });

  /** What the service would pick: the basic round only when nothing else fits. */
  const templateFor = (
    speciesId: string | null,
    speciesLabel: string,
    domain: ProductionDomain,
  ) => {
    const matching = SEED_CARE_TEMPLATES.filter((template) =>
      careTemplateMatchesUnit(template, { speciesId, speciesLabel, domain }),
    );
    const own = matching.filter((template) => !isBasicCareTemplate(template));
    expect(own.length, speciesLabel).toBeLessThanOrEqual(1);
    const [template] = own.length > 0 ? own : matching;
    if (!template) return 'none';
    return isBasicCareTemplate(template) ? 'basic' : template.name;
  };

  it('gives every species of the catalog its own schedule', () => {
    for (const { code, name, domain } of SPECIES_SEED) {
      for (const id of [code, null]) {
        expect(['basic', 'none'], name).not.toContain(
          templateFor(id, name, domain),
        );
      }
    }
  });

  it('covers every species raised in the north, by code and by spoken name', () => {
    const covered = { own: 0, basic: 0, none: [] as string[] };
    for (const { code, name, aliases, domain } of NORTH_SPECIES) {
      const picked = templateFor(code, name, domain);
      expect(templateFor(null, name, domain), name).toBe(picked);
      for (const alias of aliases) {
        // "Tôm" alone or a breed name may only reach the basic round.
        expect([picked, 'basic'], `${name}: ${alias}`).toContain(
          templateFor(null, alias, domain),
        );
      }
      if (picked === 'none') covered.none.push(name);
      else covered[picked === 'basic' ? 'basic' : 'own'] += 1;
    }
    expect(covered).toMatchInlineSnapshot(`
      {
        "basic": 37,
        "none": [
          "Ong mật",
          "Tằm",
          "Dế",
          "Trùn quế",
          "Ruồi lính đen",
          "Chim yến",
          "Hàu Thái Bình Dương",
        ],
        "own": 33,
      }
    `);
  });

  it('keeps every schedule doable, without gaps, and sourced', () => {
    for (const template of SEED_CARE_TEMPLATES) {
      expect(template.scope.sources.length, template.name).toBeGreaterThan(0);
      const { tasks } = generateCareTasksForTemplate({
        template,
        startDate: '2026-01-01',
        existingPlantingOnStart: false,
      });
      const perDay = new Map<string, number>();
      for (const { dueDate } of tasks) {
        perDay.set(dueDate, (perDay.get(dueDate) ?? 0) + 1);
      }
      // No day is overloaded and no week goes by without care.
      expect(Math.max(...perDay.values()), template.name).toBeLessThanOrEqual(
        3,
      );
      const days = [...perDay.keys()].map(
        (day) => Date.parse(day) / 86_400_000,
      );
      const gaps = days.slice(1).map((day, i) => day - (days[i] ?? day));
      expect(Math.max(...gaps), template.name).toBeLessThanOrEqual(3);
      expect(tasks.at(-1)?.taskType === 'harvest', template.name).toBe(
        !isBasicCareTemplate(template),
      );
    }
  });

  it('never borrows the schedule of another animal or purpose', () => {
    for (const [id, label, domain, expected] of [
      [null, 'Ngan', 'LIVESTOCK', 'Ngan thịt'],
      ['LIVESTOCK_MUSCOVY_DUCK', 'Vịt xiêm', 'LIVESTOCK', 'Ngan thịt'],
      [null, 'Vịt xiêm', 'LIVESTOCK', 'Ngan thịt'],
      ['LIVESTOCK_CHICKEN', 'Gà đẻ', 'LIVESTOCK', 'basic'],
      [null, 'Gà tây', 'LIVESTOCK', 'basic'],
      ['LIVESTOCK_CATTLE', 'Bò sữa', 'LIVESTOCK', 'basic'],
      ['AQUA_SHRIMP', 'Tôm thẻ', 'AQUA', 'Tôm thẻ chân trắng'],
      ['AQUA_SHRIMP', 'Tôm sú', 'AQUA', 'Tôm sú'],
      [null, 'Cải bắp', 'CROP', 'Cải bắp'],
      [null, 'Xà lách xoong', 'CROP', 'basic'],
      [null, 'Cà phê', 'CROP', 'basic'],
      [null, 'Nấm rơm', 'CROP', 'none'],
      [null, 'Ong mật', 'LIVESTOCK', 'none'],
    ] as const) {
      expect(templateFor(id, label, domain), label).toBe(expected);
    }
  });

  it('plans the basic round from today whatever the age', () => {
    const template = SEED_CARE_TEMPLATES.find(
      (item) => isBasicCareTemplate(item) && item.domain === 'LIVESTOCK',
    );
    if (!template) throw new Error('missing template');
    const { tasks, warnings } = generateCareTasksForTemplate({
      template,
      startDate: '2024-01-01',
      existingPlantingOnStart: false,
      today: '2026-11-10',
    });
    expect(tasks[0]?.dueDate).toBe('2026-11-10');
    expect(tasks.at(-1)?.dueDate).toBe('2027-01-08');
    expect(warnings[0]).toContain('lịch cơ bản');
  });

  it('starts from today for a flock already growing and names missed vaccines', () => {
    const template = SEED_CARE_TEMPLATES.find((item) =>
      item.name.includes('Gà'),
    );
    if (!template) throw new Error('missing template');
    const plan = (today: string) =>
      generateCareTasksForTemplate({
        template,
        startDate: '2026-10-01',
        existingPlantingOnStart: false,
        today,
      });
    const { tasks, warnings } = plan('2026-11-10');
    expect(tasks[0]).toMatchObject({
      taskType: 'feeding',
      dueDate: '2026-11-10',
      expiresOn: '2026-11-11',
    });
    expect(warnings[0]).toContain('ngày tuổi');
    expect(warnings[1]).toContain('Vắc-xin Marek');
    expect(warnings[1]).not.toContain('cúm gia cầm');
    // Long past the selling day only the sale is left, not an empty plan.
    expect(plan('2027-06-01').tasks).toMatchObject([{ taskType: 'harvest' }]);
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
