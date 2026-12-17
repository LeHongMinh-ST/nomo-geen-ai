import { EventType, SiteType } from '@prisma/client';
import { badRequest, conflict } from '../../../shared/errors/domain-error.js';
import { normalizeText } from '../../../shared/utils/text.util.js';

export const ALLOWED_EVENT_TYPES: Record<string, true> = {
  [EventType.PLANTING]: true,
  [EventType.WATERING]: true,
  [EventType.WEEDING]: true,
  [EventType.PRUNING]: true,
  [EventType.MANUAL_PEST_REMOVAL]: true,
  [EventType.OBSERVATION]: true,
};

export const ALLOWED_SITE_TYPES: Record<string, true> = {
  [SiteType.LUONG]: true,
  [SiteType.CHAU]: true,
  [SiteType.GIAN]: true,
  [SiteType.NHA_MANG]: true,
  [SiteType.RUONG]: true,
};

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
      'Loại khu vực chưa được hỗ trợ trong MVP-1.',
    );
  }
  if (!input.name.trim()) {
    throw badRequest('SITE_NAME_REQUIRED', 'Tên khu vực không được rỗng.');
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
  for (const key of Object.keys(payload)) {
    if (UNSAFE_PAYLOAD_KEYS.includes(key)) {
      throw badRequest(
        'UNSAFE_EVENT_CONTENT',
        'Sự kiện không được chứa thông tin thuốc, phân bón hoặc hóa chất ở MVP-1.',
      );
    }
  }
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
    'Đã có khu vực tương tự. Chọn dùng lại khu vực cũ hoặc xác nhận tạo mới.',
    { candidates },
  );
}
