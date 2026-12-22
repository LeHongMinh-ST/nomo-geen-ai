import {
  EventType,
  FarmType,
  ProductionDomain,
  SiteType,
} from '@prisma/client';
import { badRequest, conflict } from '../../../shared/errors/domain-error.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { validateLocation } from '../../access-household/domain/household.js';

export const ALLOWED_EVENT_TYPES: Record<string, true> = {
  [EventType.PLANTING]: true,
  [EventType.WATERING]: true,
  [EventType.WEEDING]: true,
  [EventType.PRUNING]: true,
  [EventType.MANUAL_PEST_REMOVAL]: true,
  [EventType.OBSERVATION]: true,
  [EventType.FERTILIZING]: true,
  [EventType.PESTICIDE_APPLICATION]: true,
  [EventType.FEEDING]: true,
  [EventType.VACCINATION]: true,
  [EventType.WEIGHING]: true,
  [EventType.EGG_COLLECTION]: true,
  [EventType.WATER_QUALITY_CHECK]: true,
  [EventType.HARVEST]: true,
};

export const ALLOWED_SITE_TYPES: Record<string, true> = {
  [SiteType.LUONG]: true,
  [SiteType.CHAU]: true,
  [SiteType.GIAN]: true,
  [SiteType.NHA_MANG]: true,
  [SiteType.RUONG]: true,
  [SiteType.VUON]: true,
  [SiteType.CHUONG]: true,
  [SiteType.AO]: true,
};

const PRODUCTION_DOMAINS: Record<string, true> = Object.fromEntries(
  Object.values(ProductionDomain).map((value) => [value, true]),
);

export function assertProductionDomain(value: unknown): ProductionDomain {
  if (typeof value !== 'string' || !PRODUCTION_DOMAINS[value]) {
    throw badRequest(
      'INVALID_PRODUCTION_DOMAIN',
      'Lĩnh vực sản xuất không hợp lệ.',
    );
  }
  return value as ProductionDomain;
}

export function speciesDomainPrefix(
  speciesId: string | null | undefined,
): ProductionDomain | null {
  if (!speciesId) return null;
  if (speciesId.startsWith('CROP_')) return 'CROP';
  if (speciesId.startsWith('LIVESTOCK_')) return 'LIVESTOCK';
  if (speciesId.startsWith('AQUA_')) return 'AQUA';
  return null;
}

export const FARM_PROFILE_FIELDS = [
  'displayName',
  'type',
  'status',
  'provinceCode',
  'communeCode',
  'areaM2',
  'purpose',
  'soilType',
  'soilNotes',
  'baselineInputNote',
  'expectedStartAt',
  'waterSource',
] as const;

export const FARM_PROFILE_META_KEYS: Record<string, true> = {
  intent: true,
  localRef: true,
  rawText: true,
  targetId: true,
  baseVersion: true,
  profileVersion: true,
};

export interface ProfileProvenanceEntry {
  path: string;
  value: unknown;
  source: string;
  status: string;
  confidence?: number;
  rawValue?: unknown;
  updatedAt?: string;
  updatedBy?: string;
}

const FARM_TYPES: Record<string, true> = Object.fromEntries(
  Object.values(FarmType).map((value) => [value, true]),
);
const FARM_STATUSES: Record<string, true> = {
  ACTIVE: true,
  ARCHIVED: true,
};
const UNIT_STATUSES: Record<string, true> = {
  ACTIVE: true,
  HARVESTED: true,
  CLOSED: true,
};

/** DTO class instances carry explicit undefined fields; treat them as absent. */
function stripUndefined(raw: Record<string, unknown>): Record<string, unknown> {
  const defined: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== undefined) defined[key] = value;
  }
  return defined;
}
const SITE_STATUSES: Record<string, true> = {
  ACTIVE: true,
  ARCHIVED: true,
};

export function assertPositiveNumber(
  value: unknown,
  code = 'INVALID_AREA',
  message = 'Diện tích phải lớn hơn 0.',
): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw badRequest(code, message);
  }
  return value;
}

function normalizeNullableString(
  value: unknown,
  maxLength: number,
  code: string,
  message: string,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw badRequest(code, message);
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLength) throw badRequest(code, message);
  return trimmed;
}

function normalizeRequiredString(
  value: unknown,
  maxLength: number,
  code: string,
  message: string,
): string {
  if (typeof value !== 'string') throw badRequest(code, message);
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    throw badRequest(code, message);
  }
  return trimmed;
}

function normalizeLocationCode(
  value: unknown,
  code = 'INVALID_LOCATION',
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw badRequest(code, 'Mã tỉnh/xã không hợp lệ.');
  }
  const trimmed = value.trim().toUpperCase();
  if (!trimmed) return null;
  return trimmed;
}

function normalizeDateValue(
  value: unknown,
  code: string,
  message: string,
): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) throw badRequest(code, message);
  return date;
}

/**
 * Validate and normalize profile fields from a PATCH payload or capture draft.
 * Absent keys are omitted; nullable fields can be cleared with null.
 */
export function normalizeProfilePatch(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  raw = stripUndefined(raw);
  const out: Record<string, unknown> = {};
  if (Object.hasOwn(raw, 'displayName')) {
    out.displayName = normalizeRequiredString(
      raw.displayName,
      160,
      'INVALID_FARM_NAME',
      'Tên vườn cần từ 1 đến 160 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'type')) {
    if (typeof raw.type !== 'string' || !FARM_TYPES[raw.type]) {
      throw badRequest('INVALID_FARM_TYPE', 'Loại vườn không hợp lệ.');
    }
    out.type = raw.type;
  }
  if (Object.hasOwn(raw, 'status')) {
    if (typeof raw.status !== 'string' || !FARM_STATUSES[raw.status]) {
      throw badRequest('INVALID_FARM_STATUS', 'Trạng thái vườn không hợp lệ.');
    }
    out.status = raw.status;
  }
  if (Object.hasOwn(raw, 'provinceCode')) {
    out.provinceCode = normalizeLocationCode(raw.provinceCode);
  }
  if (Object.hasOwn(raw, 'communeCode')) {
    out.communeCode = normalizeLocationCode(raw.communeCode);
  }
  if (Object.hasOwn(raw, 'areaM2')) {
    out.areaM2 =
      raw.areaM2 === null || raw.areaM2 === undefined
        ? null
        : assertPositiveNumber(raw.areaM2);
  }
  if (Object.hasOwn(raw, 'purpose')) {
    out.purpose = normalizeNullableString(
      raw.purpose,
      160,
      'INVALID_FARM_PURPOSE',
      'Mục đích tối đa 160 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'soilType')) {
    out.soilType = normalizeNullableString(
      raw.soilType,
      80,
      'INVALID_SOIL_TYPE',
      'Loại đất tối đa 80 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'soilNotes')) {
    out.soilNotes = normalizeNullableString(
      raw.soilNotes,
      2000,
      'INVALID_SOIL_NOTES',
      'Ghi chú đất tối đa 2000 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'baselineInputNote')) {
    out.baselineInputNote = normalizeNullableString(
      raw.baselineInputNote,
      2000,
      'INVALID_BASELINE_INPUT_NOTE',
      'Ghi chú nền dinh dưỡng tối đa 2000 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'expectedStartAt')) {
    out.expectedStartAt = normalizeDateValue(
      raw.expectedStartAt,
      'INVALID_EXPECTED_START_AT',
      'Ngày dự kiến bắt đầu không hợp lệ.',
    );
  }
  if (Object.hasOwn(raw, 'waterSource')) {
    out.waterSource = normalizeNullableString(
      raw.waterSource,
      80,
      'INVALID_WATER_SOURCE',
      'Nguồn nước tối đa 80 ký tự.',
    );
  }
  return out;
}

export function assertFarmLocation(
  status: string,
  provinceCode: unknown,
  communeCode: unknown,
): { provinceCode: string | null; communeCode: string | null } {
  const province =
    typeof provinceCode === 'string' && provinceCode.trim()
      ? provinceCode.trim()
      : null;
  const commune =
    typeof communeCode === 'string' && communeCode.trim()
      ? communeCode.trim()
      : null;
  if (!province && !commune) {
    if (status === 'ACTIVE') {
      throw badRequest(
        'FARM_LOCATION_REQUIRED',
        'Trang trại đang hoạt động cần tỉnh và xã.',
      );
    }
    return { provinceCode: null, communeCode: null };
  }
  if (!province || !commune) {
    if (status === 'ACTIVE') {
      throw badRequest(
        'FARM_LOCATION_REQUIRED',
        'Trang trại đang hoạt động cần đủ tỉnh và xã.',
      );
    }
    throw badRequest('INVALID_LOCATION', 'Mã tỉnh/xã không hợp lệ.');
  }
  const location = validateLocation(province, commune);
  return location;
}

function normalizeProvenanceValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  return value;
}

function isProvenanceEntry(value: unknown): value is ProfileProvenanceEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'path' in value &&
    typeof value.path === 'string' &&
    'source' in value &&
    typeof value.source === 'string'
  );
}

export function mergeProfileProvenance(
  existing: unknown,
  incoming: Array<{
    path: string;
    value: unknown;
    source?: unknown;
    status?: unknown;
    confidence?: unknown;
    rawValue?: unknown;
  }>,
  meta?: { updatedAt?: string; updatedBy?: string },
): ProfileProvenanceEntry[] {
  const byPath = new Map<string, ProfileProvenanceEntry>();
  if (Array.isArray(existing)) {
    for (const entry of existing) {
      if (isProvenanceEntry(entry)) {
        byPath.set(entry.path, entry);
      }
    }
  }
  for (const entry of incoming) {
    if (!entry.path) continue;
    const source =
      typeof entry.source === 'string' && entry.source
        ? entry.source
        : 'user_text';
    const status =
      typeof entry.status === 'string' && entry.status
        ? entry.status
        : 'confirmed';
    const next: ProfileProvenanceEntry = {
      path: entry.path,
      value: normalizeProvenanceValue(entry.value),
      source,
      status,
      ...(typeof entry.confidence === 'number'
        ? { confidence: entry.confidence }
        : {}),
      ...(entry.rawValue !== undefined
        ? { rawValue: normalizeProvenanceValue(entry.rawValue) }
        : {}),
      ...(meta?.updatedAt ? { updatedAt: meta.updatedAt } : {}),
      ...(meta?.updatedBy ? { updatedBy: meta.updatedBy } : {}),
    };
    byPath.set(entry.path, next);
  }
  return [...byPath.values()];
}

/**
 * Changing a unit's species label invalidates any catalog identity it carried.
 * Callers must reset speciesId/catalogStatus unless the label is unchanged.
 */
export function withCatalogResetForSpeciesChange(
  current: { speciesLabel: string },
  patch: Record<string, unknown>,
): Record<string, unknown> {
  if (typeof patch.speciesLabel !== 'string') return patch;
  if (patch.speciesLabel === current.speciesLabel) return patch;
  return {
    ...patch,
    speciesId: Object.hasOwn(patch, 'speciesId') ? patch.speciesId : null,
    catalogStatus: 'UNVERIFIED',
  };
}

export function normalizeUnitPatch(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  raw = stripUndefined(raw);
  const out: Record<string, unknown> = {};
  if (Object.hasOwn(raw, 'speciesLabel')) {
    out.speciesLabel = normalizeRequiredString(
      raw.speciesLabel,
      160,
      'INVALID_SPECIES_LABEL',
      'Tên loài cần từ 1 đến 160 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'variety')) {
    out.variety = normalizeNullableString(
      raw.variety,
      160,
      'INVALID_VARIETY',
      'Giống tối đa 160 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'purpose')) {
    out.purpose = normalizeNullableString(
      raw.purpose,
      80,
      'INVALID_UNIT_PURPOSE',
      'Mục đích tối đa 80 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'plantingMethod')) {
    out.plantingMethod = normalizeNullableString(
      raw.plantingMethod,
      80,
      'INVALID_PLANTING_METHOD',
      'Phương thức trồng tối đa 80 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'startDate')) {
    const date = normalizeDateValue(
      raw.startDate,
      'INVALID_START_DATE',
      'Ngày bắt đầu không hợp lệ.',
    );
    if (!date) {
      throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
    }
    out.startDate = date;
  }
  if (Object.hasOwn(raw, 'areaM2')) {
    out.areaM2 =
      raw.areaM2 === null || raw.areaM2 === undefined
        ? null
        : assertPositiveNumber(
            raw.areaM2,
            'INVALID_UNIT_AREA',
            'Diện tích phải lớn hơn 0.',
          );
  }
  if (Object.hasOwn(raw, 'plantCount')) {
    if (raw.plantCount === null || raw.plantCount === undefined) {
      out.plantCount = null;
    } else if (
      typeof raw.plantCount !== 'number' ||
      !Number.isInteger(raw.plantCount) ||
      raw.plantCount <= 0
    ) {
      throw badRequest(
        'INVALID_PLANT_COUNT',
        'Số lượng cây phải là số nguyên dương.',
      );
    } else {
      out.plantCount = raw.plantCount;
    }
  }
  if (Object.hasOwn(raw, 'stockCount')) {
    if (raw.stockCount === null || raw.stockCount === undefined) {
      out.stockCount = null;
    } else if (
      typeof raw.stockCount !== 'number' ||
      !Number.isInteger(raw.stockCount) ||
      raw.stockCount <= 0
    ) {
      throw badRequest(
        'INVALID_STOCK_COUNT',
        'Số lượng con/đàn phải là số nguyên dương.',
      );
    } else {
      out.stockCount = raw.stockCount;
    }
  }
  if (Object.hasOwn(raw, 'domain')) {
    out.domain = assertProductionDomain(raw.domain);
  }
  if (Object.hasOwn(raw, 'speciesId')) {
    out.speciesId = normalizeNullableString(
      raw.speciesId,
      80,
      'INVALID_SPECIES_ID',
      'Mã loài tối đa 80 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'status')) {
    if (typeof raw.status !== 'string' || !UNIT_STATUSES[raw.status]) {
      throw badRequest(
        'INVALID_UNIT_STATUS',
        'Trạng thái đơn vị sản xuất không hợp lệ.',
      );
    }
    out.status = raw.status;
  }
  return out;
}

export function normalizeSitePatch(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  raw = stripUndefined(raw);
  const out: Record<string, unknown> = {};
  if (Object.hasOwn(raw, 'name')) {
    out.name = normalizeRequiredString(
      raw.name,
      160,
      'INVALID_SITE_NAME',
      'Tên nơi trồng, nuôi cần từ 1 đến 160 ký tự.',
    );
  }
  if (Object.hasOwn(raw, 'type')) {
    if (typeof raw.type !== 'string' || !ALLOWED_SITE_TYPES[raw.type]) {
      throw badRequest(
        'UNSUPPORTED_SITE_TYPE',
        'Kiểu nơi trồng, nuôi chưa được hỗ trợ trong MVP-1.',
      );
    }
    out.type = raw.type;
  }
  if (Object.hasOwn(raw, 'areaM2')) {
    out.areaM2 =
      raw.areaM2 === null || raw.areaM2 === undefined
        ? null
        : assertPositiveNumber(
            raw.areaM2,
            'INVALID_SITE_AREA',
            'Diện tích phải lớn hơn 0.',
          );
  }
  if (Object.hasOwn(raw, 'status')) {
    if (typeof raw.status !== 'string' || !SITE_STATUSES[raw.status]) {
      throw badRequest(
        'INVALID_SITE_STATUS',
        'Trạng thái nơi trồng, nuôi không hợp lệ.',
      );
    }
    out.status = raw.status;
  }
  return out;
}

const UNSAFE_PAYLOAD_KEYS = [
  'chemical',
  'pesticide',
  'herbicide',
  'fungicide',
  'fertilizer',
  'dosage',
  'dose',
  'productName',
  'activeIngredient',
];

export function assertSiteInput(input: {
  type: string;
  name: string;
  areaM2?: number | null;
}): void {
  if (!ALLOWED_SITE_TYPES[input.type]) {
    throw badRequest(
      'UNSUPPORTED_SITE_TYPE',
      'Kiểu nơi trồng, nuôi chưa được hỗ trợ trong MVP-1.',
    );
  }
  if (!input.name.trim()) {
    throw badRequest(
      'SITE_NAME_REQUIRED',
      'Tên nơi trồng, nuôi không được rỗng.',
    );
  }
  if (input.areaM2 !== undefined && input.areaM2 !== null) {
    if (!Number.isFinite(input.areaM2) || input.areaM2 <= 0) {
      throw badRequest('INVALID_SITE_AREA', 'Diện tích phải lớn hơn 0.');
    }
  }
}

export function assertStartDate(date: Date, now = new Date()): void {
  if (Number.isNaN(date.getTime())) {
    throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
  }
  const tolerance = 24 * 60 * 60 * 1000;
  if (date.getTime() > now.getTime() + tolerance) {
    throw badRequest(
      'START_DATE_IN_FUTURE',
      'Ngày bắt đầu không được vượt quá ngày hiện tại quá 1 ngày.',
    );
  }
}

/** A crop that is only planned may start later, but not years ahead. */
export function assertPlannedStartDate(date: Date, now = new Date()): void {
  if (Number.isNaN(date.getTime())) {
    throw badRequest('INVALID_START_DATE', 'Ngày bắt đầu không hợp lệ.');
  }
  if (date.getTime() > now.getTime() + 366 * 24 * 60 * 60 * 1000) {
    throw badRequest(
      'START_DATE_TOO_FAR',
      'Ngày dự kiến trồng không được quá một năm kể từ hôm nay.',
    );
  }
}

export function assertEventAllowed(
  eventType: string,
  payload: Record<string, unknown>,
): void {
  if (!ALLOWED_EVENT_TYPES[eventType]) {
    throw badRequest(
      'UNSUPPORTED_EVENT_TYPE',
      'Loại sự kiện chưa được hỗ trợ trong MVP-1.',
    );
  }
  const isInputApplication =
    eventType === EventType.FERTILIZING ||
    eventType === EventType.PESTICIDE_APPLICATION ||
    eventType === EventType.VACCINATION;
  if (isInputApplication) return;
  for (const key of Object.keys(payload)) {
    if (UNSAFE_PAYLOAD_KEYS.includes(key)) {
      throw badRequest(
        'UNSAFE_EVENT_CONTENT',
        'Sự kiện không được chứa thông tin thuốc, phân bón hoặc hóa chất ở MVP-1.',
      );
    }
  }
}

export function prepareUnitUpdate(
  current: {
    speciesLabel: string;
    speciesId?: string | null;
    domain?: ProductionDomain | null;
  },
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const patch = withCatalogResetForSpeciesChange(
    current,
    normalizeUnitPatch(raw),
  );
  if (patch.domain !== undefined && patch.speciesId !== undefined) {
    assertDomainMatchesSpecies(
      String(patch.domain),
      patch.speciesId as string | null,
    );
  }
  if (
    patch.domain !== undefined &&
    patch.speciesId === undefined &&
    current.speciesId
  ) {
    assertDomainMatchesSpecies(String(patch.domain), current.speciesId);
  }
  return patch;
}

function assertDomainMatchesSpecies(
  domain: string,
  speciesId: string | null,
): void {
  const speciesDomain = speciesDomainPrefix(speciesId);
  if (speciesDomain && speciesDomain !== domain) {
    throw badRequest(
      'SPECIES_DOMAIN_MISMATCH',
      'Loài không thuộc lĩnh vực sản xuất đã chọn.',
      { domain, speciesId },
    );
  }
}

export interface NewProductionUnitInput {
  speciesLabel: string;
  speciesId: string | null;
  domain: ProductionDomain;
  catalogStatus: 'VERIFIED' | 'UNVERIFIED';
  startDate: Date;
  areaM2: number | null;
  plantCount: number | null;
  stockCount: number | null;
  variety?: string;
  purpose?: string;
  plantingMethod?: string;
}

export function parseNewProductionUnitInput(
  payload: Record<string, unknown>,
  now: Date = new Date(),
): NewProductionUnitInput {
  const speciesLabel = String(payload.speciesLabel ?? '').trim();
  if (!speciesLabel) {
    throw badRequest('SPECIES_REQUIRED', 'Cần loài cây/vật nuôi.');
  }
  const rawStartDate =
    typeof payload.startDate === 'string'
      ? payload.startDate
      : now.toISOString();
  const startDate = new Date(rawStartDate);
  if (payload.planned === true) assertPlannedStartDate(startDate, now);
  else assertStartDate(startDate, now);
  const speciesId =
    typeof payload.speciesId === 'string' && payload.speciesId.trim()
      ? payload.speciesId.trim()
      : null;
  const domain =
    payload.domain === undefined
      ? 'CROP'
      : assertProductionDomain(payload.domain);
  const speciesDomain = speciesDomainPrefix(speciesId);
  if (speciesDomain && speciesDomain !== domain) {
    throw badRequest(
      'SPECIES_DOMAIN_MISMATCH',
      'Loài không thuộc lĩnh vực sản xuất đã chọn.',
      { domain, speciesId },
    );
  }
  const catalogStatus =
    payload.catalogStatus === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED';
  if (catalogStatus === 'VERIFIED' && !speciesId) {
    throw badRequest(
      'SPECIES_NOT_VERIFIED',
      'Loài cây chưa có trong danh mục đã duyệt.',
    );
  }
  const areaM2 =
    payload.areaM2 === undefined || payload.areaM2 === null
      ? null
      : assertPositiveNumber(
          payload.areaM2,
          'INVALID_UNIT_AREA',
          'Diện tích phải lớn hơn 0.',
        );
  let plantCount: number | null = null;
  if (payload.plantCount !== undefined && payload.plantCount !== null) {
    if (
      typeof payload.plantCount !== 'number' ||
      !Number.isInteger(payload.plantCount) ||
      payload.plantCount <= 0
    ) {
      throw badRequest(
        'INVALID_PLANT_COUNT',
        'Số lượng cây phải là số nguyên dương.',
      );
    }
    plantCount = payload.plantCount;
  }
  let stockCount: number | null = null;
  if (payload.stockCount !== undefined && payload.stockCount !== null) {
    if (
      typeof payload.stockCount !== 'number' ||
      !Number.isInteger(payload.stockCount) ||
      payload.stockCount <= 0
    ) {
      throw badRequest(
        'INVALID_STOCK_COUNT',
        'Số lượng con/đàn phải là số nguyên dương.',
      );
    }
    stockCount = payload.stockCount;
  }
  return {
    speciesLabel,
    speciesId,
    domain,
    catalogStatus,
    startDate,
    areaM2,
    plantCount,
    stockCount,
    ...(typeof payload.variety === 'string'
      ? { variety: payload.variety }
      : {}),
    ...(typeof payload.purpose === 'string'
      ? { purpose: payload.purpose }
      : {}),
    ...(typeof payload.plantingMethod === 'string'
      ? { plantingMethod: payload.plantingMethod }
      : {}),
  };
}

export interface SiteLike {
  id: string;
  type: SiteType;
  name: string;
  areaM2: number | null;
}

export function findDuplicateSite(
  candidate: { type: string; name: string; areaM2?: number | null },
  existing: SiteLike[],
): SiteLike | null {
  const candidateName = normalizeText(candidate.name);
  for (const site of existing) {
    if (site.type !== candidate.type) continue;
    if (normalizeText(site.name) !== candidateName) continue;
    if (
      candidate.areaM2 === undefined ||
      candidate.areaM2 === null ||
      site.areaM2 === null
    ) {
      return site;
    }
    const diff = Math.abs(site.areaM2 - candidate.areaM2);
    const threshold = Math.max(0.5, site.areaM2 * 0.1);
    if (diff <= threshold) return site;
  }
  return null;
}

export function duplicateSiteError(candidates: SiteLike[]) {
  return conflict(
    'DUPLICATE_SITE',
    'Đã có nơi trồng, nuôi tương tự. Chọn dùng lại nơi trồng, nuôi cũ hoặc xác nhận tạo mới.',
    { candidates },
  );
}

export function assertSiteNotDuplicate(
  candidate: { type: string; name: string; areaM2?: number | null },
  existing: SiteLike[],
): void {
  const duplicate = findDuplicateSite(candidate, existing);
  if (duplicate) {
    throw duplicateSiteError([duplicate]);
  }
}

export interface GardenAreaSummary {
  gardenM2: number | null;
  /** Total of the places whose area is known. */
  allocatedM2: number;
  /** Null when the garden area is unknown; negative when over-allocated. */
  remainingM2: number | null;
  sitesWithoutArea: number;
}

/** One place for "how much of the garden is used", for the card and /farm. */
export function summarizeGardenArea(
  gardenM2: number | null,
  sites: Array<{ areaM2: number | null }>,
): GardenAreaSummary {
  const round = (value: number) => Math.round(value * 100) / 100;
  const allocatedM2 = round(
    sites.reduce((sum, site) => sum + (site.areaM2 ?? 0), 0),
  );
  return {
    gardenM2,
    allocatedM2,
    remainingM2: gardenM2 === null ? null : round(gardenM2 - allocatedM2),
    sitesWithoutArea: sites.filter((site) => site.areaM2 === null).length,
  };
}
