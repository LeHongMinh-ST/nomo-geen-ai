import { describe, expect, it, vi } from 'vitest';
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
import { matchSpecies } from '../../../knowledge/domain/species-matcher.js';
import { CaptureDraftBuilder } from '../drafting/capture-draft-builder.js';
import { renameAutoNamedSite } from '../drafting/capture-draft-pure.js';
import { describeDrafts } from '../drafting/capture-support.js';

describe('CaptureDraftBuilder care events', () => {
  it('saves yesterday care events on yesterday and shows the date on confirm', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T03:00:00.000Z'));
    try {
      const builder = new CaptureDraftBuilder(
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
        undefined as never,
      );
      const drafts = await builder.buildDrafts({
        text: 'Hôm qua tôi tưới rau',
        item: {
          intent: 'log_care_event',
          slots: { eventType: 'watering' },
          confidence: 0.85,
          rawQuote: 'Hôm qua tôi tưới rau',
        },
        intent: 'log_care_event',
        source: 'user_text',
        confidence: 0.85,
        sessionContext: { unitId: 'unit-1', siteId: 'site-1' },
        householdId: 'household-1',
        modality: 'TEXT',
        units: [
          {
            id: 'unit-1',
            speciesLabel: 'Cải ngọt',
            siteId: 'site-1',
            domain: 'CROP',
            site: { id: 'site-1', name: 'Luống Cải ngọt', type: 'LUONG' },
          },
        ],
      });
      const event = drafts.find((draft) => draft.entityType === 'EVENT_LOG');
      expect(event?.payload.occurredAt).toBe('2026-12-21T16:59:00.000Z');
      expect(event?.payload.timePrecision).toBe('DAY');
      expect(describeDrafts(drafts)).toContain('21/12/2026');

      // Asked which open task it was, "không phải, hôm qua" answers both.
      if (!event) throw new Error('thiếu nhật ký');
      const today = structuredClone(event);
      today.payload.occurredAt = '2026-12-22T03:00:00.000Z';
      today.payload.careTaskOptions = [
        { id: 'late', title: 'Tưới nước', dueDate: '2026-12-21' },
        { id: 'due', title: 'Tưới nước', dueDate: '2026-12-22' },
      ];
      expect(
        await builder.applyClarificationReply(
          [today],
          'Không phải, hôm qua',
          'user_voice',
          [],
        ),
      ).toBe(true);
      expect(today.payload.careTaskIds).toEqual(['late']);
      expect(describeDrafts([today])).toContain('21/12/2026');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('CaptureDraftBuilder edit + other work in one sentence', () => {
  it('leaves the settled move alone while asking about the other work', async () => {
    const builder = new CaptureDraftBuilder(
      undefined as never,
      undefined as never,
      {
        listOpenTasks: async () => [],
        todayDate: () => '2026-12-22',
      } as never,
      undefined as never,
      undefined as never,
    );
    const base = {
      fieldProvenance: [],
      missingRequired: [],
      missingRecommended: [],
      warnings: [],
      status: 'DRAFT' as const,
    };
    const move = {
      ...base,
      operation: 'UPDATE' as const,
      entityType: 'CARE_PLAN' as const,
      targetId: 'task-1',
      baseVersion: 1,
      payload: { intent: 'reschedule_care_task', dueDate: '2026-12-23' },
    };
    const event = {
      ...base,
      operation: 'CREATE' as const,
      entityType: 'EVENT_LOG' as const,
      payload: { intent: 'log_care_event', eventType: 'weeding' },
    };
    const units = [
      {
        id: 'unit-1',
        speciesLabel: 'Cải ngọt',
        siteId: 'site-1',
        domain: 'CROP',
        site: { id: 'site-1', name: 'Luống Cải ngọt', type: 'LUONG' },
      },
    ];
    vi.spyOn(builder as never, 'loadExistingHousehold').mockResolvedValue(
      {} as never,
    );
    await builder.applyClarificationReply(
      [move, event],
      'Cải ngọt',
      'user_text',
      units,
      [],
      'household-1',
    );
    expect(move.payload).toEqual({
      intent: 'reschedule_care_task',
      dueDate: '2026-12-23',
    });
    expect(event).toMatchObject({ payload: { unitId: 'unit-1' } });
  });
});

describe('CaptureDraftBuilder new planting', () => {
  const plant = async (
    text: string,
    speciesLabel: string,
    extra: Record<string, unknown> = {},
    provinceCode = 'HUE',
  ) => {
    const catalog = SPECIES_SEED.map((entry) => ({
      ...entry,
      id: entry.code,
      isGeneric: entry.isGeneric ?? false,
    }));
    const builder = new CaptureDraftBuilder(
      {
        resolveSpeciesText: async (value: string) =>
          matchSpecies(value, catalog).map(({ species }) => ({
            speciesId: species.id,
            name: species.name,
            isGeneric: species.isGeneric,
            domain: species.domain,
          })),
        list: async () => [
          { code: 'HUE', name: 'Thành phố Huế' },
          { code: 'BN', name: 'Tỉnh Bắc Ninh' },
        ],
      } as never,
      undefined as never,
      undefined as never,
      { findProfileFarm: async () => ({ provinceCode }) } as never,
      undefined as never,
    );
    return builder.buildDrafts({
      text,
      item: {
        intent: 'create_crop_planting',
        slots: { speciesLabel, ...extra },
        confidence: 0.95,
        rawQuote: text,
      },
      intent: 'create_crop_planting',
      source: 'user_text',
      confidence: 0.95,
      sessionContext: {},
      householdId: 'household-1',
      modality: 'TEXT',
      units: [],
    });
  };

  const area = async (...args: Parameters<typeof plant>) => {
    const [site] = await plant(...args);
    return site?.fieldProvenance.find((entry) => entry.path === 'areaM2');
  };

  it('converts sào by the province of the farm, not by the model', async () => {
    const said = 'trồng 2 sào cải ngọt';
    const wrong = { areaM2: 720 };
    expect(await area(said, 'cải ngọt', wrong, 'HUE')).toMatchObject({
      value: 1000,
      rawValue: '2 sào',
    });
    expect(await area(said, 'cải ngọt', {}, 'BN')).toMatchObject({
      value: 720,
    });
  });

  it('marks only a spoken estimate as approximate', async () => {
    expect(
      await area('trồng luống cải ngọt khoảng 10 mét vuông', 'cải ngọt'),
    ).toMatchObject({ value: 10, status: 'approx' });
    expect(
      await area('trồng luống cải ngọt tám mét vuông', 'cải ngọt'),
    ).toMatchObject({ value: 8, status: 'auto' });
  });

  it('keeps the count, variety, method and day that were said', async () => {
    const drafts = await plant(
      'Hôm qua trồng 1 luống cải ngọt 20 m2, 100 cây, giống F1, gieo hạt',
      'cải ngọt',
      {
        variety: 'F1',
        plantingMethod: 'gieo hạt',
        purpose: 'để bán',
        startDate: '2024-01-01',
      },
    );
    const payload = drafts.find(
      (draft) => draft.entityType === 'PRODUCTION_UNIT',
    )?.payload;
    expect(payload).toMatchObject({
      plantCount: 100,
      variety: 'F1',
      plantingMethod: 'gieo hạt',
    });
    // Never said, so the model may not add it.
    expect(payload).not.toHaveProperty('purpose');
    expect(String(payload?.startDate)).not.toContain('2024');
  });

  it('does not read a density as a plant count', async () => {
    const drafts = await plant(
      'trồng cải ngọt 20 m2, 10 cây trên mét vuông',
      'cải ngọt',
    );
    expect(drafts[1]?.payload).not.toHaveProperty('plantCount');
  });

  it.each([
    ['rau cải xanh', 'Cải xanh', 'CROP_MUSTARD_GREEN'],
    ['cải bẹ xanh', 'Cải xanh', 'CROP_MUSTARD_GREEN'],
    ['rau cải ngọt', 'Cải ngọt', 'CROP_CABBAGE_SWEET'],
  ])(
    'keeps "%s" as its own species and names the bed after it',
    async (said, name, id) => {
      const drafts = await plant(`Tôi vừa trồng 1 luống ${said}`, said);
      const site = drafts.find((draft) => draft.entityType === 'SITE');
      const unit = drafts.find(
        (draft) => draft.entityType === 'PRODUCTION_UNIT',
      );
      expect(unit?.payload).toMatchObject({
        speciesLabel: name,
        speciesId: id,
      });
      expect(site?.payload).toMatchObject({
        siteType: 'LUONG',
        name: `Luống ${name}`,
      });
      expect(
        site?.fieldProvenance.find((entry) => entry.path === 'siteType')
          ?.source,
      ).toBe('user_text');
      expect(describeDrafts(drafts)).toMatch(
        new RegExp(
          `^Bạn xác nhận lưu: Trồng ${name} tại Luống ${name} từ ngày \\d{2}/\\d{2}/\\d{4}, chưa có diện tích\\.$`,
        ),
      );
    },
  );

  it('asks which species when only a group name was said', async () => {
    const drafts = await plant('Tôi vừa trồng 1 luống rau cải', 'rau cải');
    const unit = drafts.find((draft) => draft.entityType === 'PRODUCTION_UNIT');
    expect(unit?.payload.speciesLabel).toBeUndefined();
    expect(unit?.missingRequired).toContain('species');
  });

  it('reads the site type the user said and renames an auto-named site', async () => {
    const drafts = await plant('Tôi trồng 2 chậu ớt', 'ớt', {
      stockCount: 2,
      siteType: 'chậu',
    });
    expect(describeDrafts(drafts)).not.toContain('con');
    const site = drafts.find((draft) => draft.entityType === 'SITE');
    if (!site) throw new Error('Expected site');
    expect(site.payload).toMatchObject({ siteType: 'CHAU', name: 'Chậu Ớt' });
    site.payload.siteType = 'RUONG';
    renameAutoNamedSite(drafts, site);
    expect(site.payload.name).toBe('Ruộng Ớt');
  });
});
