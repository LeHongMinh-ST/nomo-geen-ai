import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import { FIELD_SOURCES } from '../../../shared/context/capture-draft.js';
import { badRequest } from '../../../shared/errors/domain-error.js';
import {
  HOUSEHOLD_PROFILE_ERRORS,
  HOUSEHOLD_PROFILE_FIELDS,
  HOUSEHOLD_PROFILE_META_KEYS,
  HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
} from '../../../shared/household-profile.js';
import { isPrescriptionRequest } from '../../../shared/safety/safety-text.js';
import {
  isValidDateString,
  isValidTimeString,
} from '../../../shared/time/vietnam-time.js';
import {
  normalizeHouseholdProfilePatch,
  validateLocation,
} from '../../access-household/domain/household.js';
import {
  assertFarmLocation,
  FARM_PROFILE_FIELDS,
  FARM_PROFILE_META_KEYS,
  normalizeProfilePatch,
} from '../../farm-records/domain/farm-records.js';
import { parseSingleAppliedAt } from '../../safety-decision/domain/safety-time.js';
import {
  ALLOWED_CAPTURE_INTENTS,
  CARE_EVENT_TYPES,
  type CaptureIntentCode,
  INPUT_APPLICATION_EVENT_TYPES,
} from './capture.types.js';
import {
  type ExistingHouseholdProfile,
  hasExistingLocation,
  householdDraftHasChange,
} from './household-planner.js';

const ALLOWED_SOURCES = new Set<string>(FIELD_SOURCES);
const ALLOWED_CARE = new Set<string>(CARE_EVENT_TYPES);
const ALLOWED_INPUT_APPLICATION = new Set<string>(
  INPUT_APPLICATION_EVENT_TYPES,
);
const ALLOWED_OUTPUT_TYPES = new Set<string>([
  'PRODUCE',
  'MEAT',
  'EGG',
  'MILK',
  'AQUA',
]);
const UNSAFE_KEY_PATTERN =
  /(chemical|pesticide|fertilizer|herbicide|fungicide|dosage|dose|thuoc|phan bon|hoa chat)/i;

export function isAllowedIntent(intent: string): intent is CaptureIntentCode {
  return (ALLOWED_CAPTURE_INTENTS as readonly string[]).includes(intent);
}

export function isSafetyBlocked(text: string): boolean {
  return isPrescriptionRequest(text);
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

export function recomputeMissingRequired(
  drafts: CaptureDraftInput[],
  existing?: ExistingHouseholdProfile,
): void {
  for (const draft of drafts) {
    const payload = draft.payload;
    const intent = String(payload.intent ?? '');
    const missing: string[] = [];
    if (
      intent === 'create_crop_planting' &&
      draft.entityType === 'PRODUCTION_UNIT' &&
      draft.operation !== 'UPDATE'
    ) {
      const hasLabel =
        typeof payload.speciesLabel === 'string' &&
        payload.speciesLabel.trim().length > 0;
      const verifiedLike =
        payload.catalogStatus !== 'UNVERIFIED' &&
        typeof payload.speciesId === 'string' &&
        payload.speciesId.trim().length > 0;
      const unverifiedSpecies =
        payload.catalogStatus === 'UNVERIFIED' && hasLabel;
      if (!hasLabel || (!verifiedLike && !unverifiedSpecies)) {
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
    if (
      (intent === 'declare_farm_profile' || intent === 'update_farm_profile') &&
      draft.entityType === 'FARM_PROFILE'
    ) {
      if (intent === 'declare_farm_profile') {
        if (
          typeof payload.displayName !== 'string' ||
          !payload.displayName.trim()
        ) {
          missing.push('farmName');
        }
        if (
          typeof payload.provinceCode !== 'string' ||
          !payload.provinceCode.trim() ||
          typeof payload.communeCode !== 'string' ||
          !payload.communeCode.trim()
        ) {
          missing.push('location');
        }
      } else {
        if (
          typeof draft.targetId !== 'string' ||
          !draft.targetId.trim() ||
          typeof draft.baseVersion !== 'number'
        ) {
          missing.push('profile');
        }
        const hasProfileField = FARM_PROFILE_FIELDS.some((field) =>
          Object.hasOwn(payload, field),
        );
        if (!hasProfileField) {
          missing.push('profileUpdate');
        }
      }
    }
    if (
      (intent === 'onboarding_conversation' ||
        intent === 'update_household_profile') &&
      draft.entityType === 'HOUSEHOLD_PROFILE'
    ) {
      const hasProvince =
        typeof payload.provinceCode === 'string' &&
        payload.provinceCode.trim().length > 0;
      const hasCommune =
        typeof payload.communeCode === 'string' &&
        payload.communeCode.trim().length > 0;
      if (intent === 'onboarding_conversation') {
        const hasLocation =
          (hasProvince && hasCommune) ||
          (!hasProvince && !hasCommune && hasExistingLocation(existing));
        if (!hasLocation) missing.push('householdLocation');
      } else if (hasProvince !== hasCommune) {
        missing.push('householdLocation');
      }
      if (intent === 'update_household_profile') {
        const hasField =
          HOUSEHOLD_PROFILE_FIELDS.some((field) =>
            Object.hasOwn(payload, field),
          ) && householdDraftHasChange(draft, existing);
        if (!hasField) missing.push('householdProfileUpdate');
      }
    }
    if (
      intent === 'record_input_application' &&
      draft.entityType === 'EVENT_LOG'
    ) {
      const eventType = String(payload.eventType ?? '').toLowerCase();
      if (!ALLOWED_INPUT_APPLICATION.has(eventType)) missing.push('eventType');
      if (typeof payload.unitId !== 'string' || !payload.unitId.trim()) {
        missing.push('target');
      }
      if (
        typeof payload.productKey !== 'string' ||
        !payload.productKey.trim()
      ) {
        missing.push('product');
      }
      if (typeof payload.appliedAt !== 'string' || !payload.appliedAt.trim()) {
        missing.push('appliedAt');
      }
      const outputType = String(payload.outputType ?? '').toUpperCase();
      if (!ALLOWED_OUTPUT_TYPES.has(outputType)) missing.push('outputType');
    }
    if (intent === 'request_care_plan' && draft.entityType === 'CARE_PLAN') {
      const hasUnit =
        typeof payload.unitId === 'string' && payload.unitId.trim().length > 0;
      if (!hasUnit) {
        missing.push('target');
      } else {
        if (
          typeof payload.templateId !== 'string' ||
          !payload.templateId.trim() ||
          typeof payload.templateVersion !== 'number'
        ) {
          missing.push('template');
        }
        if (!Array.isArray(payload.tasks) || payload.tasks.length === 0) {
          if (!missing.includes('template')) missing.push('template');
        }
        if (
          typeof payload.startDate !== 'string' ||
          !isValidDateString(payload.startDate)
        ) {
          missing.push('startDate');
        }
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
  const template = (
    key: keyof typeof HOUSEHOLD_PROFILE_QUESTION_TEMPLATES,
  ) => ({
    question: HOUSEHOLD_PROFILE_QUESTION_TEMPLATES[key].question,
    options:
      options.length > 0
        ? options
        : HOUSEHOLD_PROFILE_QUESTION_TEMPLATES[key].chips.map((chip) => ({
            value: chip.value,
            label: chip.label,
          })),
  });
  if (slot === 'species') {
    return {
      question: HOUSEHOLD_PROFILE_QUESTION_TEMPLATES.species.question,
      options,
    };
  }
  if (
    slot === 'householdLocation' ||
    slot === 'householdProfileUpdate' ||
    slot === 'productionStart' ||
    slot === 'productionScale' ||
    slot === 'displayName' ||
    slot === 'goals' ||
    slot === 'sensitiveGroups'
  ) {
    return template(slot);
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
  if (slot === 'farmName') {
    return { question: 'Bạn muốn đặt tên hồ sơ vườn là gì?', options };
  }
  if (slot === 'location') {
    return {
      question: 'Vườn của bạn ở tỉnh và xã nào ạ?',
      options,
    };
  }
  if (slot === 'profile') {
    return {
      question: 'Bạn chưa có hồ sơ vườn. Bạn muốn khai báo hồ sơ mới không?',
      options,
    };
  }
  if (slot === 'profileUpdate') {
    return {
      question: 'Bạn muốn cập nhật thông tin nào của hồ sơ vườn?',
      options,
    };
  }
  if (slot === 'template') {
    return {
      question:
        'Chưa có mẫu kế hoạch chăm sóc đã duyệt cho loại cây này. Bạn muốn chọn loại cây khác không?',
      options,
    };
  }
  if (slot === 'startDate') {
    return {
      question: 'Bạn muốn bắt đầu kế hoạch chăm sóc từ ngày nào?',
      options,
    };
  }
  if (slot === 'product') {
    return {
      question: 'Bạn đã dùng sản phẩm nào (tên/nhãn đã có trong danh mục)?',
      options,
    };
  }
  if (slot === 'appliedAt') {
    return {
      question: 'Bạn đã bón/phun vào ngày hoặc lúc nào?',
      options: [],
    };
  }
  if (slot === 'outputType') {
    return {
      question: 'Bạn cần kiểm tra an toàn cho sản phẩm thu hoạch nào?',
      options: [
        { value: 'PRODUCE', label: 'Rau/quả (PRODUCE)' },
        { value: 'MEAT', label: 'Thịt (MEAT)' },
        { value: 'EGG', label: 'Trứng (EGG)' },
        { value: 'MILK', label: 'Sữa (MILK)' },
        { value: 'AQUA', label: 'Thủy sản (AQUA)' },
      ],
    };
  }
  return { question: 'Bạn cần bổ sung thông tin gì thêm?', options: [] };
}

export async function assertValidHouseholdLocations(
  drafts: CaptureDraftInput[],
  locationPairExists: (
    provinceCode: string,
    communeCode: string,
  ) => Promise<boolean>,
): Promise<void> {
  for (const draft of drafts) {
    if (draft.entityType !== 'HOUSEHOLD_PROFILE') continue;
    const payload = draft.payload;
    if (
      typeof payload.provinceCode !== 'string' ||
      typeof payload.communeCode !== 'string' ||
      !payload.provinceCode.trim() ||
      !payload.communeCode.trim()
    ) {
      continue;
    }
    const location = validateLocation(
      payload.provinceCode,
      payload.communeCode,
    );
    if (
      !(await locationPairExists(location.provinceCode, location.communeCode))
    ) {
      const { code, message } = HOUSEHOLD_PROFILE_ERRORS.locationNotFound;
      throw badRequest(code, message, location);
    }
  }
}

export function assertValidDrafts(
  drafts: CaptureDraftInput[],
  options?: {
    allowMissingRequired?: boolean;
    existingHousehold?: ExistingHouseholdProfile;
  },
): void {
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
    recomputeMissingRequired([draft], options?.existingHousehold);
    if (draft.missingRequired.length > 0) {
      if (options?.allowMissingRequired) continue;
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
    } else if (
      intent === 'declare_farm_profile' ||
      intent === 'update_farm_profile'
    ) {
      validateFarmProfileDraft(draft, intent);
    } else if (intent === 'request_care_plan') {
      validateCarePlanDraft(draft);
    } else if (intent === 'record_input_application') {
      validateInputApplicationDraft(draft);
    } else if (
      intent === 'onboarding_conversation' ||
      intent === 'update_household_profile'
    ) {
      validateHouseholdProfileDraft(draft, intent, options?.existingHousehold);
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
    if (
      draft.operation !== 'UPDATE' &&
      (typeof payload.name !== 'string' || !payload.name.trim())
    ) {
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
    const hasSpeciesLabel =
      typeof payload.speciesLabel === 'string' &&
      payload.speciesLabel.trim().length > 0;
    const hasSpeciesId =
      typeof payload.speciesId === 'string' &&
      payload.speciesId.trim().length > 0;
    if (
      draft.operation !== 'UPDATE' &&
      (!hasSpeciesLabel ||
        (payload.catalogStatus !== 'UNVERIFIED' && !hasSpeciesId))
    ) {
      throw badRequest(
        'SPECIES_REQUIRED',
        'Cần loài cây/vật nuôi để tạo bản nháp.',
      );
    }
    if (
      payload.domain !== undefined &&
      !['CROP', 'LIVESTOCK', 'AQUA'].includes(String(payload.domain))
    ) {
      throw badRequest(
        'INVALID_PRODUCTION_DOMAIN',
        'Lĩnh vực sản xuất không hợp lệ.',
      );
    }
    if (
      payload.catalogStatus !== undefined &&
      payload.catalogStatus !== 'VERIFIED' &&
      payload.catalogStatus !== 'UNVERIFIED'
    ) {
      throw badRequest(
        'INVALID_CATALOG_STATUS',
        'Trạng thái danh mục loài không hợp lệ.',
      );
    }
    if (
      draft.operation !== 'UPDATE' &&
      payload.catalogStatus === 'VERIFIED' &&
      (typeof payload.speciesId !== 'string' || !payload.speciesId.trim())
    ) {
      throw badRequest(
        'SPECIES_NOT_VERIFIED',
        'Loài cây chưa có trong danh mục đã duyệt.',
      );
    }
    if (
      typeof payload.stockCount !== 'undefined' &&
      payload.stockCount !== null &&
      (typeof payload.stockCount !== 'number' ||
        !Number.isInteger(payload.stockCount) ||
        payload.stockCount <= 0)
    ) {
      throw badRequest(
        'INVALID_STOCK_COUNT',
        'Số lượng con/đàn phải là số nguyên dương.',
      );
    }
    if (
      typeof payload.speciesId === 'string' &&
      typeof payload.domain === 'string'
    ) {
      const speciesDomain = payload.speciesId.startsWith('LIVESTOCK_')
        ? 'LIVESTOCK'
        : payload.speciesId.startsWith('AQUA_')
          ? 'AQUA'
          : payload.speciesId.startsWith('CROP_')
            ? 'CROP'
            : null;
      if (speciesDomain && speciesDomain !== payload.domain) {
        throw badRequest(
          'SPECIES_DOMAIN_MISMATCH',
          'Loài không thuộc lĩnh vực sản xuất đã chọn.',
          { domain: payload.domain, speciesId: payload.speciesId },
        );
      }
    }
  }
  if (draft.entityType === 'EVENT_LOG') {
    const eventType = String(payload.eventType ?? '').toLowerCase();
    const expectedEventType =
      payload.domain === 'LIVESTOCK' || payload.domain === 'AQUA'
        ? 'observation'
        : 'planting';
    if (eventType !== expectedEventType) {
      throw badRequest(
        'INVALID_PLANTING_EVENT',
        'Sự kiện bắt đầu sản xuất không hợp lệ.',
      );
    }
  }
}

function validateInputApplicationDraft(draft: CaptureDraftInput): void {
  if (draft.entityType !== 'EVENT_LOG') {
    throw badRequest(
      'INVALID_APPLICATION_ENTITY',
      'Bản ghi sử dụng thuốc/phân phải là EVENT_LOG.',
    );
  }
  const payload = draft.payload;
  const eventType = String(payload.eventType ?? '').toLowerCase();
  if (!ALLOWED_INPUT_APPLICATION.has(eventType)) {
    throw badRequest(
      'INPUT_APPLICATION_EVENT_NOT_ALLOWED',
      'Loại sự kiện bón/phun chưa được hỗ trợ.',
      { eventType },
    );
  }
  if (typeof payload.unitId !== 'string' || !payload.unitId.trim()) {
    throw badRequest(
      'APPLICATION_TARGET_REQUIRED',
      'Cần chọn đơn vị sản xuất để ghi nhận bón/phun.',
    );
  }
  if (typeof payload.productKey !== 'string' || !payload.productKey.trim()) {
    throw badRequest(
      'PRODUCT_REQUIRED',
      'Cần sản phẩm đã được duyệt trong danh mục.',
    );
  }
  if (typeof payload.appliedAt !== 'string' || !payload.appliedAt.trim()) {
    throw badRequest('APPLIED_AT_REQUIRED', 'Cần thời điểm đã bón/phun.');
  }
  const outputType = String(payload.outputType ?? '').toUpperCase();
  if (!ALLOWED_OUTPUT_TYPES.has(outputType)) {
    throw badRequest(
      'OUTPUT_TYPE_REQUIRED',
      'Cần xác định loại sản phẩm thu hoạch để tra thời gian cách ly.',
    );
  }
  try {
    parseSingleAppliedAt(payload.appliedAt.trim());
  } catch {
    throw badRequest('INVALID_APPLIED_AT', 'Thời điểm bón/phun không hợp lệ.');
  }
  for (const path of ['productKey', 'appliedAt']) {
    const entry = draft.fieldProvenance.find((item) => item.path === path);
    if (entry && (entry.source === 'default' || entry.source === 'context')) {
      throw badRequest(
        'SAFETY_FIELD_SOURCE_INVALID',
        'Thông tin an toàn bắt buộc phải do người dùng xác nhận.',
        { path, source: entry.source },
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

function validateCarePlanDraft(draft: CaptureDraftInput): void {
  if (draft.entityType !== 'CARE_PLAN') {
    throw badRequest(
      'ENTITY_TYPE_MISMATCH',
      'Kế hoạch chăm sóc cần loại thực thể CARE_PLAN.',
    );
  }
  if (draft.operation !== 'CREATE') {
    throw badRequest(
      'OPERATION_MISMATCH',
      'Kế hoạch chăm sóc chỉ hỗ trợ thao tác tạo mới.',
    );
  }
  const payload = draft.payload;
  if (typeof payload.unitId !== 'string' || !payload.unitId.trim()) {
    throw badRequest(
      'CARE_PLAN_UNIT_REQUIRED',
      'Kế hoạch chăm sóc cần đơn vị sản xuất.',
    );
  }
  if (
    typeof payload.templateId !== 'string' ||
    !payload.templateId.trim() ||
    typeof payload.templateVersion !== 'number' ||
    !Number.isInteger(payload.templateVersion) ||
    payload.templateVersion < 1
  ) {
    throw badRequest(
      'CARE_PLAN_TEMPLATE_REQUIRED',
      'Kế hoạch chăm sóc cần mẫu đã duyệt và phiên bản.',
    );
  }
  if (
    typeof payload.startDate !== 'string' ||
    !isValidDateString(payload.startDate)
  ) {
    throw badRequest(
      'INVALID_CARE_PLAN_START_DATE',
      'Ngày bắt đầu kế hoạch chăm sóc không hợp lệ.',
    );
  }
  if (!Array.isArray(payload.tasks) || payload.tasks.length === 0) {
    throw badRequest(
      'CARE_PLAN_TASKS_REQUIRED',
      'Kế hoạch chăm sóc cần danh sách việc.',
    );
  }
  for (const rawTask of payload.tasks) {
    if (
      typeof rawTask !== 'object' ||
      rawTask === null ||
      Array.isArray(rawTask)
    ) {
      throw badRequest('INVALID_CARE_TASK', 'Việc chăm sóc không hợp lệ.');
    }
    const task = rawTask as Record<string, unknown>;
    if (
      typeof task.title !== 'string' ||
      !task.title.trim() ||
      task.title.length > 240
    ) {
      throw badRequest(
        'INVALID_CARE_TASK_TITLE',
        'Tiêu đề việc chăm sóc không hợp lệ.',
      );
    }
    if (
      typeof task.taskType !== 'string' ||
      !task.taskType.trim() ||
      task.taskType.length > 40
    ) {
      throw badRequest(
        'INVALID_CARE_TASK_TYPE',
        'Loại việc chăm sóc không hợp lệ.',
      );
    }
    if (!isValidDateString(task.dueDate)) {
      throw badRequest(
        'INVALID_CARE_TASK_DUE_DATE',
        'Ngày đến hạn của việc chăm sóc không hợp lệ.',
      );
    }
    if (
      task.dueTime !== undefined &&
      task.dueTime !== null &&
      !isValidTimeString(task.dueTime)
    ) {
      throw badRequest(
        'INVALID_CARE_TASK_DUE_TIME',
        'Giờ đến hạn của việc chăm sóc không hợp lệ.',
      );
    }
    if (typeof task.safetyRequired !== 'boolean') {
      throw badRequest(
        'INVALID_CARE_TASK_SAFETY',
        'Cờ an toàn của việc chăm sóc không hợp lệ.',
      );
    }
    if (
      task.instructions !== undefined &&
      task.instructions !== null &&
      (typeof task.instructions !== 'string' || task.instructions.length > 2000)
    ) {
      throw badRequest(
        'INVALID_CARE_TASK_INSTRUCTIONS',
        'Hướng dẫn việc chăm sóc không hợp lệ.',
      );
    }
  }
}

function validateFarmProfileDraft(
  draft: CaptureDraftInput,
  intent: 'declare_farm_profile' | 'update_farm_profile',
): void {
  if (draft.entityType !== 'FARM_PROFILE') {
    throw badRequest(
      'ENTITY_TYPE_MISMATCH',
      'Hồ sơ vườn cần loại thực thể FARM_PROFILE.',
    );
  }
  if (intent === 'declare_farm_profile' && draft.operation !== 'CREATE') {
    throw badRequest(
      'OPERATION_MISMATCH',
      'Khai báo hồ sơ vườn cần thao tác tạo mới.',
    );
  }
  if (intent === 'update_farm_profile' && draft.operation !== 'UPDATE') {
    throw badRequest(
      'OPERATION_MISMATCH',
      'Cập nhật hồ sơ vườn cần thao tác cập nhật.',
    );
  }
  const payload = draft.payload;
  const patch = normalizeProfilePatch(payload);
  if (intent === 'update_farm_profile') {
    if (
      typeof draft.targetId !== 'string' ||
      !draft.targetId.trim() ||
      typeof draft.baseVersion !== 'number' ||
      !Number.isInteger(draft.baseVersion) ||
      draft.baseVersion < 1
    ) {
      throw badRequest(
        'PROFILE_TARGET_REQUIRED',
        'Bản nháp cập nhật hồ sơ cần targetId và baseVersion.',
      );
    }
  } else {
    // Declaring a profile always requires a location, including ARCHIVED drafts.
    assertFarmLocation('ACTIVE', patch.provinceCode, patch.communeCode);
  }
  for (const key of Object.keys(payload)) {
    if (FARM_PROFILE_META_KEYS[key]) continue;
    if (!(FARM_PROFILE_FIELDS as readonly string[]).includes(key)) {
      throw badRequest(
        'INVALID_PROFILE_FIELD',
        'Trường hồ sơ vườn không hợp lệ.',
        { field: key },
      );
    }
    if (!draft.fieldProvenance.some((entry) => entry.path === key)) {
      throw badRequest(
        'PROVENANCE_REQUIRED',
        'Thiếu nguồn gốc trường dữ liệu hồ sơ vườn.',
        { field: key },
      );
    }
  }
}

function validateHouseholdProfileDraft(
  draft: CaptureDraftInput,
  intent: 'onboarding_conversation' | 'update_household_profile',
  existing?: ExistingHouseholdProfile,
): void {
  if (draft.entityType !== 'HOUSEHOLD_PROFILE') {
    const { code, message } = HOUSEHOLD_PROFILE_ERRORS.entityTypeMismatch;
    throw badRequest(code, message);
  }
  if (draft.operation !== 'UPDATE') {
    const { code, message } = HOUSEHOLD_PROFILE_ERRORS.operationMismatch;
    throw badRequest(code, message);
  }
  const payload = draft.payload;
  const patchInput: Record<string, unknown> = {};
  for (const key of Object.keys(payload)) {
    if (HOUSEHOLD_PROFILE_META_KEYS[key]) continue;
    if (!(HOUSEHOLD_PROFILE_FIELDS as readonly string[]).includes(key)) {
      const { code, message } = HOUSEHOLD_PROFILE_ERRORS.invalidField;
      throw badRequest(code, message, { field: key });
    }
    if (!draft.fieldProvenance.some((entry) => entry.path === key)) {
      throw badRequest(
        'PROVENANCE_REQUIRED',
        'Thiếu nguồn gốc trường dữ liệu hồ sơ hộ.',
        { field: key },
      );
    }
    patchInput[key] = payload[key];
  }
  const hasPayloadLocation =
    typeof payload.provinceCode === 'string' &&
    payload.provinceCode.trim().length > 0 &&
    typeof payload.communeCode === 'string' &&
    payload.communeCode.trim().length > 0;
  if (
    intent === 'onboarding_conversation' &&
    !hasPayloadLocation &&
    !hasExistingLocation(existing)
  ) {
    const { code, message } = HOUSEHOLD_PROFILE_ERRORS.locationRequired;
    throw badRequest(code, message);
  }
  if (Object.keys(patchInput).length === 0) {
    if (intent === 'update_household_profile') {
      // Throws HOUSEHOLD_PROFILE_EMPTY; onboarding with context location is valid.
      normalizeHouseholdProfilePatch(patchInput);
    }
    return;
  }
  // Validates enum values and province/commune pair; throws INVALID_* codes.
  const patch = normalizeHouseholdProfilePatch(patchInput);
  if (
    intent === 'onboarding_conversation' &&
    !hasExistingLocation(existing) &&
    (!patch.provinceCode || !patch.communeCode)
  ) {
    const { code, message } = HOUSEHOLD_PROFILE_ERRORS.locationRequired;
    throw badRequest(code, message);
  }
}
