import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { SPECIES_SEED } from '../../../knowledge/domain/species-catalog.js';
import { matchSpecies } from '../../../knowledge/domain/species-matcher.js';
import { CaptureDraftBuilder } from '../drafting/capture-draft-builder.js';

const PRODUCTS = [
  {
    productKey: 'ABAGREEN_3_6EC',
    version: 1,
    name: 'AbaGreen 3.6EC',
    status: 'APPROVED',
    targetUses: [{ outputType: 'PRODUCE' }],
  },
  {
    productKey: 'TOLTRAVET',
    version: 2,
    name: 'ToltraVet',
    status: 'APPROVED',
    targetUses: [{ outputType: 'MEAT' }],
  },
];

const SPECIES = SPECIES_SEED.map((species) => ({
  ...species,
  id: species.code,
}));

export const builder = new CaptureDraftBuilder(
  {
    resolveSpeciesText: async (text: string) =>
      matchSpecies(text, SPECIES).map(({ species }) => ({
        speciesId: species.id,
        name: species.name,
        isGeneric: species.isGeneric,
        domain: species.domain,
      })),
    resolveAlias: async () => [],
    resolveLocationText: async (text: string) => ({
      match: text.includes('Đông Anh')
        ? { provinceCode: '01', communeCode: '00454' }
        : null,
      candidates: [],
    }),
    list: async () => [],
  } as never,
  {
    findApprovedProductByText: async (text: string) =>
      PRODUCTS.find((item) =>
        text
          .toLowerCase()
          .includes(item.name.toLowerCase().split(' ')[0] ?? ''),
      ) ?? null,
  } as never,
  { listOpenTasks: async () => [], todayDate: () => '2026-12-25' } as never,
  { findProfileFarm: async () => null } as never,
  { getHousehold: async () => ({ household: {} }) } as never,
);

export const UNITS = [
  ['u1', 'Cải ngọt', 'CROP', 'Luống 1'],
  ['u2', 'Rau muống', 'CROP', 'Luống 2'],
  ['u3', 'Gà thả vườn', 'LIVESTOCK', 'Chuồng 1'],
].map(([id = '', speciesLabel = '', domain = '', name = '']) => ({
  id,
  speciesLabel,
  domain,
  siteId: `s-${id}`,
  site: { id: `s-${id}`, name, type: 'LUONG' },
}));

export const work = (
  entityType: CaptureDraftInput['entityType'],
  payload: Record<string, unknown>,
): CaptureDraftInput => ({
  operation: 'CREATE',
  entityType,
  payload,
  fieldProvenance: [],
  missingRequired: [],
  missingRecommended: [],
  warnings: [],
  status: 'DRAFT',
});
export const NOW = '2026-12-25T03:00:00.000Z';
export const DAY = (day: string) =>
  // Whole days are kept at the end of that day in Vietnam.
  `${day}T16:59:00.000Z`;
export const water = (extra = {}) =>
  work('EVENT_LOG', {
    intent: 'log_care_event',
    eventType: 'watering',
    unitId: 'u2',
    siteId: 's-u2',
    unitLabel: 'Rau muống - Luống 2',
    occurredAt: NOW,
    ...extra,
  });
export const fert = (extra = {}) =>
  work('EVENT_LOG', {
    intent: 'record_input_application',
    eventType: 'fertilizing',
    unitId: 'u1',
    siteId: 's-u1',
    unitLabel: 'Cải ngọt - Luống 1',
    productText: 'Phân NPK',
    outputType: 'PRODUCE',
    appliedAt: '2026-12-24',
    occurredAt: DAY('2026-12-24'),
    timePrecision: 'DAY',
    ...extra,
  });
export const spray = (extra = {}) =>
  fert({
    eventType: 'pesticide_application',
    productKey: 'ABAGREEN_3_6EC',
    productVersion: 1,
    productText: 'AbaGreen 3.6EC',
    ...extra,
  });
export const harvest = (extra = {}) =>
  work('EVENT_LOG', {
    intent: 'record_harvest',
    eventType: 'harvest',
    unitId: 'u2',
    siteId: 's-u2',
    outputType: 'PRODUCE',
    occurredAt: NOW,
    timePrecision: 'EXACT',
    ...extra,
  });
export const planting = (
  unit = {},
  site = {},
  diary = true,
): CaptureDraftInput[] => {
  const drafts = [
    work('SITE', {
      intent: 'create_crop_planting',
      localRef: 'site-1',
      siteType: 'CHUONG',
      name: 'Chuồng Vịt',
      ...site,
    }),
    work('PRODUCTION_UNIT', {
      intent: 'create_crop_planting',
      localRef: 'unit-1',
      siteRef: 'site-1',
      speciesId: 'LIVESTOCK_DUCK',
      speciesLabel: 'Vịt',
      catalogStatus: 'VERIFIED',
      domain: 'LIVESTOCK',
      startDate: '2026-12-25',
      ...unit,
    }),
    ...(diary
      ? [
          work('EVENT_LOG', {
            intent: 'create_crop_planting',
            domain: 'LIVESTOCK',
            eventType: 'observation',
            siteRef: 'site-1',
            unitRef: 'unit-1',
            occurredAt: NOW,
          }),
        ]
      : []),
  ];
  drafts[0]?.fieldProvenance.push({
    path: 'name',
    value: 'Chuồng Vịt',
    source: 'default',
    status: 'auto',
  });
  return drafts;
};
export const plan = (unit = {}) =>
  planting(
    {
      speciesId: 'CROP_TOMATO',
      speciesLabel: 'Cà chua',
      domain: 'CROP',
      planned: true,
      startDate: undefined,
      ...unit,
    },
    { siteType: 'LUONG', name: 'Luống Cà chua' },
    false,
  );
export const farm = (extra = {}) =>
  work('FARM_PROFILE', { intent: 'declare_farm_profile', ...extra });
export const household = (extra = {}) =>
  work('HOUSEHOLD_PROFILE', { intent: 'update_household_profile', ...extra });
