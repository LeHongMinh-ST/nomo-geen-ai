import { growthOf } from '../growth-stage.js';

const stages = [
  {
    name: 'Gieo trồng',
    tasks: [
      {
        taskType: 'watering',
        offsetDays: 1,
        title: 'Tưới',
        safetyRequired: false,
      },
    ],
  },
  {
    name: 'Chăm sóc',
    tasks: [
      {
        taskType: 'watering',
        offsetDays: 3,
        title: 'Tưới',
        safetyRequired: false,
      },
      {
        taskType: 'harvest',
        offsetDays: 30,
        title: 'Thu',
        safetyRequired: true,
      },
    ],
  },
];

describe('growthOf', () => {
  const at = (today: string, plannedHarvestDate?: string) =>
    growthOf({
      stages,
      startDate: '2026-12-01',
      today,
      ...(plannedHarvestDate ? { plannedHarvestDate } : {}),
    });

  it('moves through the stages by age and names the harvest day', () => {
    expect(at('2026-12-01')).toMatchObject({ ageDays: 0, stageIndex: 0 });
    expect(at('2026-12-08')).toMatchObject({
      ageDays: 7,
      stageIndex: 1,
      expectedHarvestDate: '2026-12-31',
    });
    expect(at('2027-01-05')?.stageIndex).toBe(2);
  });

  it('follows a harvest day the household moved', () => {
    expect(at('2026-12-31', '2027-01-04')).toMatchObject({
      stageIndex: 1,
      expectedHarvestDate: '2027-01-04',
    });
  });

  it('says nothing for a crop that has not started or has no template', () => {
    expect(at('2026-11-30')).toBeNull();
    expect(
      growthOf({ stages: [], startDate: '2026-12-01', today: '2026-12-05' }),
    ).toBeNull();
  });
});
