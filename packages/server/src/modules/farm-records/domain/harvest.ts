import { badRequest } from '../../../shared/errors/domain-error.js';
import {
  HARVEST_UNITS,
  type HarvestPurpose,
  type HarvestQuality,
} from '../../../shared/text/harvest-text.js';

export const HARVEST_QUALITIES: HarvestQuality[] = [
  'poor',
  'temporary',
  'fair',
  'good',
  'excellent',
];
export const HARVEST_PURPOSES: HarvestPurpose[] = ['family', 'sell', 'gift'];
const OUTPUT_TYPES = ['PRODUCE', 'MEAT', 'EGG', 'MILK', 'AQUA'];
const MAX_QUANTITY = 1_000_000;

/** What is known about safety at the moment of picking; never "safe" by guess. */
export type HarvestSafety = 'CLEAR' | 'UNKNOWN' | 'WITHIN_WITHHOLD';

export interface HarvestDetails {
  quantity: number | null;
  quantityUnit: string | null;
  quantityApprox: boolean;
  quality: HarvestQuality | null;
  purpose: HarvestPurpose | null;
  finished: boolean;
  outputType: string | null;
}

const oneOf = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  code: string,
  message: string,
): T | null => {
  if (value === undefined || value === null || value === '') return null;
  if (
    typeof value !== 'string' ||
    !(allowed as readonly string[]).includes(value)
  ) {
    throw badRequest(code, message, { value });
  }
  return value as T;
};

/** Validates harvest facts from a form or a draft before they are stored. */
export function normalizeHarvest(raw: Record<string, unknown>): HarvestDetails {
  const hasQuantity = raw.quantity !== undefined && raw.quantity !== null;
  const quantity = hasQuantity ? raw.quantity : null;
  if (
    quantity !== null &&
    (typeof quantity !== 'number' ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > MAX_QUANTITY)
  ) {
    throw badRequest(
      'INVALID_HARVEST_QUANTITY',
      'Sản lượng phải là số lớn hơn 0.',
    );
  }
  const quantityUnit = oneOf(
    raw.quantityUnit,
    HARVEST_UNITS,
    'INVALID_HARVEST_UNIT',
    'Đơn vị sản lượng chưa được hỗ trợ.',
  );
  if (quantity !== null && !quantityUnit) {
    throw badRequest('INVALID_HARVEST_UNIT', 'Cần đơn vị của sản lượng.');
  }
  return {
    quantity: quantity as number | null,
    quantityUnit: quantity === null ? null : quantityUnit,
    quantityApprox: quantity !== null && raw.quantityApprox === true,
    quality: oneOf(
      raw.quality,
      HARVEST_QUALITIES,
      'INVALID_HARVEST_QUALITY',
      'Mức chất lượng không hợp lệ.',
    ),
    purpose: oneOf(
      raw.purpose,
      HARVEST_PURPOSES,
      'INVALID_HARVEST_PURPOSE',
      'Mục đích sử dụng không hợp lệ.',
    ),
    finished: raw.finished === true,
    outputType: oneOf(
      raw.outputType,
      OUTPUT_TYPES,
      'INVALID_OUTPUT_TYPE',
      'Loại sản phẩm thu hoạch không hợp lệ.',
    ),
  };
}

export function harvestSafetyOf(check: {
  verdict: string;
  dataCompleteness: number;
}): HarvestSafety {
  if (check.verdict === 'C') return 'WITHIN_WITHHOLD';
  return check.verdict === 'A' && check.dataCompleteness >= 100
    ? 'CLEAR'
    : 'UNKNOWN';
}

export interface HarvestRecord {
  eventId: string;
  unitId: string;
  harvestedAt: string;
  timePrecision: string;
  quantity: number | null;
  quantityUnit: string | null;
  quantityApprox: boolean;
  quality: string | null;
  purpose: string | null;
  safety: HarvestSafety;
  safeFrom: string | null;
}

export interface UnitHarvestSummary {
  unitId: string;
  count: number;
  /** One total per unit of measure; "5 kg" and "10 bó" are never added up. */
  totals: Array<{ quantity: number; unit: string; approx: boolean }>;
  withoutQuantity: number;
  /** Only when the crop has an area and something was weighed. */
  yieldKgPerM2: number | null;
  qualityCounts: Record<string, number>;
  safetyCounts: Record<HarvestSafety, number>;
  records: HarvestRecord[];
}

interface HarvestEventLike {
  id: string;
  unitId: string | null;
  occurredAt: Date;
  timePrecision: string;
  payload: unknown;
  correctsEventId: string | null;
}

const RECENT_RECORDS = 10;

/** Yield and quality per crop or herd, from what was really harvested. */
export function summarizeHarvests(
  events: HarvestEventLike[],
  units: Array<{ id: string; areaM2: number | null }>,
): UnitHarvestSummary[] {
  const corrected = new Set(events.map((event) => event.correctsEventId));
  const live = events
    .filter((event) => !corrected.has(event.id))
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  return units.flatMap((unit) => {
    const records = live
      .filter((event) => event.unitId === unit.id)
      .map((event) => recordOf(event, unit.id));
    if (records.length === 0) return [];
    const totals = new Map<string, { quantity: number; approx: boolean }>();
    const qualityCounts: Record<string, number> = {};
    const safetyCounts = { CLEAR: 0, UNKNOWN: 0, WITHIN_WITHHOLD: 0 };
    for (const record of records) {
      safetyCounts[record.safety] += 1;
      if (record.quality) {
        qualityCounts[record.quality] =
          (qualityCounts[record.quality] ?? 0) + 1;
      }
      if (record.quantity === null || !record.quantityUnit) continue;
      const total = totals.get(record.quantityUnit);
      totals.set(record.quantityUnit, {
        quantity: round((total?.quantity ?? 0) + record.quantity),
        approx: record.quantityApprox || total?.approx === true,
      });
    }
    const kg = totals.get('kg')?.quantity;
    return [
      {
        unitId: unit.id,
        count: records.length,
        totals: [...totals].map(([name, total]) => ({ ...total, unit: name })),
        withoutQuantity: records.filter((item) => item.quantity === null)
          .length,
        yieldKgPerM2:
          kg !== undefined && unit.areaM2 ? round(kg / unit.areaM2) : null,
        qualityCounts,
        safetyCounts,
        records: records.slice(0, RECENT_RECORDS),
      },
    ];
  });
}

function recordOf(event: HarvestEventLike, unitId: string): HarvestRecord {
  const payload = asRecord(event.payload);
  const safety = asRecord(payload.safety);
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  const quantity =
    typeof payload.quantity === 'number' ? payload.quantity : null;
  return {
    eventId: event.id,
    unitId,
    harvestedAt: event.occurredAt.toISOString(),
    timePrecision: event.timePrecision,
    quantity,
    quantityUnit: text(payload.quantityUnit),
    quantityApprox: payload.quantityApprox === true,
    quality: text(payload.quality),
    purpose: text(payload.purpose),
    safety:
      safety.status === 'CLEAR' || safety.status === 'WITHIN_WITHHOLD'
        ? safety.status
        : 'UNKNOWN',
    safeFrom: text(safety.safeFrom),
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
