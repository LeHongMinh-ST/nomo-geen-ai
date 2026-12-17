import { badRequest } from '../../../shared/errors/domain-error.js';
import { normalizeText } from '../../../shared/utils/text.util.js';
import {
  ALLOWED_CAPTURE_INTENTS,
  CARE_EVENT_TYPES,
  type CaptureDraftInput,
  type CaptureIntentCode,
  FIELD_SOURCES,
  type FieldProvenance,
  SAFETY_BLOCK_PATTERN,
} from './capture.types.js';

const ALLOWED_SOURCES = new Set<string>(FIELD_SOURCES);
const ALLOWED_CARE = new Set<string>(CARE_EVENT_TYPES);
const UNSAFE_KEY_PATTERN =
  /(chemical|pesticide|fertilizer|herbicide|fungicide|dosage|dose|thuoc|phan bon|hoa chat)/i;

export function isAllowedIntent(intent: string): intent is CaptureIntentCode {
  return (ALLOWED_CAPTURE_INTENTS as readonly string[]).includes(intent);
}

export function isSafetyBlocked(text: string): boolean {
  return SAFETY_BLOCK_PATTERN.test(normalizeText(text));
}

export function computeMissingRequired(drafts: CaptureDraftInput[]): string[] {
  const missing = new Set<string>();
  for (const draft of drafts) {
    for (const slot of draft.missingRequired ?? []) {
      missing.add(slot);
    }
  }
  return [...missing];
}

export function recomputeMissingRequired(drafts: CaptureDraftInput[]): void {
  for (const draft of drafts) {
    const payload = draft.payload;
    const intent = String(payload.intent ?? '');
    const missing: string[] = [];
    if (
      intent === 'create_crop_planting' &&
      draft.entityType === 'PRODUCTION_UNIT'
    ) {
      if (
        typeof payload.speciesId !== 'string' ||
        !payload.speciesId.trim() ||
        typeof payload.speciesLabel !== 'string' ||
        !payload.speciesLabel.trim()
      ) {
        missing.push('species');
      }
    }
    if (intent === 'log_care_event' && draft.entityType === 'EVENT_LOG') {
      const eventType = String(payload.eventType ?? '').toLowerCase();
      if (!ALLOWED_CARE.has(eventType)) missing.push('eventType');
      if (
        typeof payload.unitId !== 'string' &&
        typeof payload.siteId !== 'string'
      ) {
        missing.push('target');
      }
    }
    draft.missingRequired = missing;
  }
}

export function askForMissingSlot(
  missing: string[],
  options: Array<{ value: string; label: string }> = [],
): { question: string; options: Array<{ value: string; label: string }> } {
  const slot = missing[0];
  if (slot === 'species') {
    return { question: 'Bạn muốn trồng loại cây nào?', options };
  }
  if (slot === 'target') {
    return {
      question: 'Bạn muốn ghi việc này cho khu vực hoặc cây nào?',
      options,
    };
  }
  if (slot === 'eventType') {
    return {
      question: 'Bạn muốn ghi hoạt động chăm sóc nào?',
      options: [
        { value: 'watering', label: 'Tưới nước' },
        { value: 'weeding', label: 'Làm cỏ' },
        { value: 'pruning', label: 'Tỉa cành/lá' },
        { value: 'manual_pest_removal', label: 'Bắt sâu thủ công' },
        { value: 'observation', label: 'Ghi quan sát' },
      ],
    };
  }
  return { question: 'Bạn cần bổ sung thông tin gì thêm?', options: [] };
}

export function assertValidDrafts(drafts: CaptureDraftInput[]): void {
  if (drafts.length === 0) {
    throw badRequest('DRAFT_EMPTY', 'Chưa có bản nháp dữ liệu để lưu.');
  }
  for (const draft of drafts) {
    const payload = draft.payload;
    const intent = String(payload.intent ?? '');
    if (!isAllowedIntent(intent)) {
      throw badRequest(
        'INTENT_NOT_ALLOWED',
        'Ý định này chưa được hỗ trợ trong MVP-1.',
        { intent },
      );
    }
    validateProvenance(draft.fieldProvenance);
    assertNoUnsafeKeys(payload);
    recomputeMissingRequired([draft]);
    if (draft.missingRequired.length > 0) {
      throw badRequest(
        'DRAFT_MISSING_REQUIRED',
        'Bản nháp còn thiếu thông tin bắt buộc.',
        { missing: draft.missingRequired },
      );
    }
    if (intent === 'create_crop_planting') {
      validatePlantingDraft(draft);
    } else if (intent === 'log_care_event') {
      validateCareDraft(draft);
    }
  }
}

function validateProvenance(provenance: FieldProvenance[]): void {
  if (!Array.isArray(provenance)) {
    throw badRequest('PROVENANCE_REQUIRED', 'Thiếu nguồn gốc trường dữ liệu.');
  }
  for (const entry of provenance) {
    if (!ALLOWED_SOURCES.has(entry.source)) {
      throw badRequest(
        'INVALID_FIELD_SOURCE',
        'Nguồn gốc trường dữ liệu không hợp lệ.',
        entry,
      );
    }
    if (entry.path.startsWith('species') && entry.source === 'default') {
      throw badRequest(
        'SPECIES_SOURCE_INVALID',
        'Loài cây không được lấy từ giá trị mặc định.',
      );
    }
    if (entry.path.startsWith('species') && entry.source === 'context') {
      throw badRequest(
        'SPECIES_SOURCE_INVALID',
        'Loài cây cần do người dùng xác nhận.',
      );
    }
  }
}

function assertNoUnsafeKeys(payload: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(payload)) {
    if (UNSAFE_KEY_PATTERN.test(key)) {
      throw badRequest(
        'UNSAFE_DRAFT_CONTENT',
        'Bản nháp chứa thông tin thuốc/hóa chất chưa được hỗ trợ.',
        { key },
      );
    }
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      assertNoUnsafeKeys(value as Record<string, unknown>);
    }
  }
}

function validatePlantingDraft(draft: CaptureDraftInput): void {
  const payload = draft.payload;
  if (draft.entityType === 'SITE') {
    if (typeof payload.name !== 'string' || !payload.name.trim()) {
      throw badRequest('SITE_NAME_REQUIRED', 'Tên khu vực không được rỗng.');
    }
    if (
      payload.areaM2 !== undefined &&
      (typeof payload.areaM2 !== 'number' ||
        !Number.isFinite(payload.areaM2) ||
        payload.areaM2 <= 0)
    ) {
      throw badRequest('INVALID_SITE_AREA', 'Diện tích phải lớn hơn 0.');
    }
  }
  if (draft.entityType === 'PRODUCTION_UNIT') {
    if (
      typeof payload.speciesId !== 'string' ||
      typeof payload.speciesLabel !== 'string' ||
      !payload.speciesLabel.trim()
    ) {
      throw badRequest('SPECIES_REQUIRED', 'Cần loài cây để tạo bản nháp.');
    }
    if (payload.catalogStatus === 'UNVERIFIED') {
      throw badRequest(
        'SPECIES_NOT_VERIFIED',
        'Loài cây chưa có trong danh mục đã duyệt.',
      );
    }
  }
  if (draft.entityType === 'EVENT_LOG') {
    if (String(payload.eventType ?? '').toLowerCase() !== 'planting') {
      throw badRequest(
        'INVALID_PLANTING_EVENT',
        'Sự kiện trồng cây không hợp lệ.',
      );
    }
  }
}

function validateCareDraft(draft: CaptureDraftInput): void {
  if (draft.entityType !== 'EVENT_LOG') return;
  const payload = draft.payload;
  const eventType = String(payload.eventType ?? '').toLowerCase();
  if (!ALLOWED_CARE.has(eventType)) {
    throw badRequest(
      'CARE_EVENT_NOT_ALLOWED',
      'Loại hoạt động chăm sóc chưa được hỗ trợ.',
      { eventType },
    );
  }
  if (
    typeof payload.unitId !== 'string' &&
    typeof payload.siteId !== 'string'
  ) {
    throw badRequest(
      'TARGET_REQUIRED',
      'Cần chọn khu vực hoặc cây để ghi sự kiện.',
    );
  }
}
