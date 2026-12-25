import type { EntityDraft } from '@prisma/client';
import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import {
  describeHouseholdProfilePayload,
  HOUSEHOLD_GOAL_LABELS,
  HOUSEHOLD_PROFILE_CONFIRMATION_TEMPLATES,
  resolveHouseholdGoalInput,
  resolveSensitiveGroupInput,
  SENSITIVE_GROUP_LABELS,
} from '../../../../shared/household/household-profile.js';
import { displayDate } from '../../../../shared/text/display-date.js';
import { digitsInSpokenDates } from '../../../../shared/text/edit-command.js';
import { extractProfileSlots } from '../../../../shared/text/slot-extraction.js';
import {
  normalizeText,
  parseVietnameseNumber,
  spokenDecimals,
  VI_NUMBER_TOKEN_SOURCE,
} from '../../../../shared/text/text.util.js';
import {
  addDaysToDateString,
  yearlessDate,
} from '../../../../shared/time/vietnam-time.js';
import {
  DAY_MS,
  formatVnDateTime,
  parseSingleAppliedAt,
  toVnDateString,
} from '../../../safety-decision/domain/safety-time.js';
import {
  CARE_LABEL,
  type CaptureSessionContext,
} from '../../domain/capture.types.js';
import { DEFAULT_FARM_NAME } from '../../domain/household-planner.js';

type DbDraft = EntityDraft;

export function speciesCatalogStatus(
  resolvedFromCatalog: boolean,
): 'VERIFIED' | 'UNVERIFIED' {
  return resolvedFromCatalog ? 'VERIFIED' : 'UNVERIFIED';
}

export const SITE_TYPE_LABEL: Record<string, string> = {
  LUONG: 'Luống',
  CHAU: 'Chậu',
  GIAN: 'Giàn',
  NHA_MANG: 'Nhà màng',
  RUONG: 'Ruộng',
  VUON: 'Vườn',
  CHUONG: 'Chuồng',
  AO: 'Ao',
};

const HARVEST_QUALITY_LABEL: Record<string, string> = {
  poor: 'kém',
  temporary: 'tạm',
  fair: 'khá',
  good: 'tốt',
  excellent: 'rất tốt',
};
const HARVEST_PURPOSE_LABEL: Record<string, string> = {
  family: 'để nhà ăn',
  sell: 'để bán',
  gift: 'để biếu',
};

/** Starts the warning about picking too early; also how a stale one is found. */
export const HARVEST_WARNING = 'Chưa hết thời gian cách ly';

export function compactContext(
  context: CaptureSessionContext,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (context.farmId) result.farmId = context.farmId;
  if (context.siteId) result.siteId = context.siteId;
  if (context.unitId) result.unitId = context.unitId;
  if (context.careTaskId) result.careTaskId = context.careTaskId;
  if (context.screen) result.screen = context.screen;
  if (context.conversationId) result.conversationId = context.conversationId;
  return result;
}

export function draftsToInputs(drafts: DbDraft[]): CaptureDraftInput[] {
  return drafts.map((draft) => ({
    id: draft.id,
    operation: draft.operation,
    entityType: draft.entityType,
    ...(draft.targetId ? { targetId: draft.targetId } : {}),
    ...(typeof draft.baseVersion === 'number'
      ? { baseVersion: draft.baseVersion }
      : {}),
    payload: asRecord(draft.payload),
    fieldProvenance: asArray(draft.fieldProvenance).filter(
      (entry): entry is FieldProvenance =>
        typeof entry === 'object' &&
        entry !== null &&
        'path' in entry &&
        'source' in entry &&
        'status' in entry,
    ),
    missingRequired: asStringArray(draft.missingRequired),
    missingRecommended: asStringArray(draft.missingRecommended),
    warnings: asStringArray(draft.warnings),
    status: draft.status as CaptureDraftInput['status'],
  }));
}

const HOUSEHOLD_FIELD_LABELS = {
  displayName: 'họ tên',
  provinceCode: 'địa bàn',
  communeCode: 'địa bàn',
  goals: 'mục tiêu',
  sensitiveGroups: 'nhóm cần chú ý',
  householdLocation: 'địa bàn',
  species: 'loài cây/con',
  productionScale: 'quy mô',
  productionStart: 'ngày bắt đầu',
  householdProfileUpdate: 'nội dung cần sửa',
} as const;

function describeHouseholdDraft(draft: CaptureDraftInput): string {
  const payload = draft.payload;
  const provenanceFor = (path: string) =>
    draft.fieldProvenance.find((entry) => entry.path === path);
  const mark = (path: string, text: string): string => {
    const entry = provenanceFor(path);
    if (entry?.status === 'approx') return `~${text}`;
    if (entry?.status === 'deferred' || entry?.status === 'unknown') {
      return `${text} ?`;
    }
    return text;
  };
  const deferred = draft.fieldProvenance.filter(
    (entry) =>
      (entry.status === 'deferred' || entry.status === 'unknown') &&
      !['provinceCode', 'communeCode'].includes(entry.path),
  );
  const hasApprox = draft.fieldProvenance.some(
    (entry) => entry.status === 'approx',
  );
  if (deferred.length === 0 && !hasApprox) {
    return describeHouseholdProfilePayload(payload);
  }
  const details: string[] = [];
  if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
    details.push(`họ tên ${mark('displayName', payload.displayName.trim())}`);
  }
  if (
    typeof payload.provinceCode === 'string' &&
    typeof payload.communeCode === 'string'
  ) {
    details.push(
      `địa bàn ${mark('provinceCode', `${payload.provinceCode}/${payload.communeCode}`)}`,
    );
  }
  if (Array.isArray(payload.goals) && payload.goals.length > 0) {
    const labels = payload.goals
      .map((goal) =>
        String(goal) in HOUSEHOLD_GOAL_LABELS
          ? HOUSEHOLD_GOAL_LABELS[
              String(goal) as keyof typeof HOUSEHOLD_GOAL_LABELS
            ]
          : String(goal),
      )
      .map((label) => label.toLowerCase())
      .join(', ');
    details.push(`mục tiêu ${mark('goals', labels)}`);
  }
  if (
    Array.isArray(payload.sensitiveGroups) &&
    payload.sensitiveGroups.length > 0
  ) {
    const labels = payload.sensitiveGroups
      .map((group) =>
        String(group) in SENSITIVE_GROUP_LABELS
          ? SENSITIVE_GROUP_LABELS[
              String(group) as keyof typeof SENSITIVE_GROUP_LABELS
            ]
          : String(group),
      )
      .map((label) => label.toLowerCase())
      .join(', ');
    details.push(`nhóm cần chú ý ${mark('sensitiveGroups', labels)}`);
  }
  const seenDeferred = new Set<string>();
  for (const entry of deferred) {
    const label =
      HOUSEHOLD_FIELD_LABELS[
        entry.path as keyof typeof HOUSEHOLD_FIELD_LABELS
      ] ?? entry.path;
    if (seenDeferred.has(label)) continue;
    seenDeferred.add(label);
    details.push(`${label} ?`);
  }
  const prefix = HOUSEHOLD_PROFILE_CONFIRMATION_TEMPLATES.updatePrefix;
  return `${prefix}${details.length ? `: ${details.join(', ')}` : ''}.`;
}

export function canonicalGoalValues(raw: unknown): string[] {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  return values
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => resolveHouseholdGoalInput(item) ?? item.toLowerCase());
}

export function canonicalSensitiveGroupValues(raw: unknown): string[] {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  return values
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => resolveSensitiveGroupInput(item) ?? item.toLowerCase());
}

export function removeDraftField(
  draft: CaptureDraftInput,
  path: string,
): boolean {
  const existed =
    Object.hasOwn(draft.payload, path) ||
    draft.fieldProvenance.some((entry) => entry.path === path);
  delete draft.payload[path];
  draft.fieldProvenance = draft.fieldProvenance.filter(
    (entry) => entry.path !== path,
  );
  return existed;
}

export function invalidateHouseholdDependents(
  draft: CaptureDraftInput,
  changedPath: string,
  previousValue: unknown,
  nextValue: unknown,
): void {
  if (JSON.stringify(previousValue) === JSON.stringify(nextValue)) return;
  if (changedPath === 'provinceCode') {
    // Only an actual change from an existing province invalidates the prior
    // commune pair. Adding a province after entering a commune must keep the
    // commune so catalog validation can check the new pair.
    const hadProvince =
      typeof previousValue === 'string' && previousValue.trim().length > 0;
    if (
      hadProvince &&
      draft.payload.communeCode !== undefined &&
      draft.payload.communeCode !== nextValue
    ) {
      removeDraftField(draft, 'communeCode');
    }
  }
}

export function siteDraftForUnit(
  drafts: CaptureDraftInput[],
  unitDraft: CaptureDraftInput,
): CaptureDraftInput | undefined {
  if (unitDraft.entityType !== 'PRODUCTION_UNIT') return undefined;
  const siteRef = unitDraft.payload.siteRef;
  if (typeof siteRef === 'string' && siteRef.trim()) {
    const byRef = drafts.find(
      (draft) =>
        draft.entityType === 'SITE' && draft.payload.localRef === siteRef,
    );
    if (byRef) return byRef;
  }
  const siteId = unitDraft.payload.siteId;
  if (typeof siteId === 'string' && siteId.trim()) {
    const byId = drafts.find(
      (draft) =>
        draft.entityType === 'SITE' &&
        (draft.id === siteId || draft.targetId === siteId),
    );
    if (byId) return byId;
  }
  const siteDrafts = drafts.filter((draft) => draft.entityType === 'SITE');
  const unitDrafts = drafts.filter(
    (draft) => draft.entityType === 'PRODUCTION_UNIT',
  );
  return siteDrafts.length === 1 && unitDrafts.length === 1
    ? siteDrafts[0]
    : undefined;
}

const SPECIES_DEPENDENT_KEYS = [
  'variety',
  'plantingMethod',
  'carePreview',
  'careQuantityPreview',
  'schedule',
  'reminders',
  'plantingSchedule',
  'templateId',
  'tasks',
] as const;

const SCALE_DEPENDENT_KEYS = [
  'plantCount',
  'plantCountEstimate',
  'estimatedPlantCount',
  'plantCountEstimated',
  'stockCountEstimate',
  'careQuantityPreview',
] as const;

export function invalidateCropDependents(
  drafts: CaptureDraftInput[],
  target: CaptureDraftInput,
  change: 'species' | 'scale',
): void {
  const affectedUnits: CaptureDraftInput[] = [];
  if (target.entityType === 'PRODUCTION_UNIT') {
    affectedUnits.push(target);
  } else if (target.entityType === 'SITE') {
    const siteRef = target.payload.localRef;
    for (const draft of drafts) {
      if (
        draft.entityType === 'PRODUCTION_UNIT' &&
        draft.payload.siteRef === siteRef
      ) {
        affectedUnits.push(draft);
      }
    }
  }
  for (const unit of affectedUnits) {
    const keys =
      change === 'species' ? SPECIES_DEPENDENT_KEYS : SCALE_DEPENDENT_KEYS;
    for (const key of keys) removeDraftField(unit, key);
  }
  if (change === 'species') {
    // A schedule derived from the old species must not be committed.
    for (let index = drafts.length - 1; index >= 0; index -= 1) {
      const draft = drafts[index];
      if (draft?.entityType === 'CARE_PLAN') drafts.splice(index, 1);
    }
  }
}

/** Start of the over-area warning; also how a stale one is recognised. */
export const AREA_WARNING = 'Tổng diện tích nơi trồng, nuôi';

const OUTPUT_LABEL: Record<string, string> = {
  MEAT: 'thịt',
  EGG: 'trứng',
  MILK: 'sữa',
  AQUA: 'thủy sản',
};
/** parseQuantityFromText keeps units without accents; people read and hear this. */
const QUANTITY_UNIT_LABEL: Record<string, string> = {
  lit: 'lít',
  muong: 'muỗng',
  nap: 'nắp',
  binh: 'bình',
  goi: 'gói',
};

export function describeDrafts(drafts: CaptureDraftInput[]): string {
  const lines: string[] = [];
  for (const draft of drafts) {
    const payload = draft.payload;
    if (payload.intent === 'reschedule_care_task') {
      const from = String(payload.currentDueDate ?? '');
      const to = String(payload.dueDate ?? '');
      lines.push(
        `Dời việc ${String(payload.title ?? '')} (${String(payload.speciesLabel ?? '')}) từ ${displayDate(from)} sang ${displayDate(to)}${typeof payload.dueTime === 'string' ? ` lúc ${payload.dueTime}` : ''}.`,
      );
    } else if (payload.intent === 'update_production_unit') {
      const details = [
        typeof payload.areaM2 === 'number' ? `${payload.areaM2} m²` : '',
        typeof payload.plantCount === 'number'
          ? `${payload.plantCount} cây`
          : '',
        typeof payload.stockCount === 'number'
          ? `${payload.stockCount} con`
          : '',
        payload.status === 'HARVESTED' ? 'đã thu hoạch' : '',
      ].filter(Boolean);
      lines.push(
        `Cập nhật ${String(payload.unitLabel ?? 'đơn vị')}: ${details.join(', ')}.`,
      );
    } else if (payload.intent === 'create_crop_planting') {
      if (draft.entityType === 'PRODUCTION_UNIT') {
        const site = draft.payload.siteRef
          ? drafts.find(
              (item) =>
                item.entityType === 'SITE' &&
                item.payload.localRef === draft.payload.siteRef,
            )
          : undefined;
        const area =
          typeof payload.areaM2 === 'number'
            ? payload.areaM2
            : typeof site?.payload.areaM2 === 'number'
              ? site.payload.areaM2
              : undefined;
        const count =
          typeof payload.stockCount === 'number'
            ? payload.stockCount
            : undefined;
        const quantity =
          typeof payload.plantCount === 'number'
            ? `, ${payload.plantCount} cây`
            : area !== undefined && count !== undefined
              ? `, ${count} con`
              : '';
        const areaEntry =
          draft.fieldProvenance.find((entry) => entry.path === 'areaM2') ??
          site?.fieldProvenance.find((entry) => entry.path === 'areaM2');
        const areaText =
          area !== undefined
            ? `, ${areaEntry?.status === 'approx' ? '~' : ''}${area} m²`
            : count !== undefined
              ? `, ${count} con`
              : payload.domain === 'LIVESTOCK' || payload.domain === 'AQUA'
                ? ', chưa có số lượng'
                : payload.planned === true
                  ? ''
                  : ', chưa có diện tích';
        const place =
          typeof site?.payload.name === 'string'
            ? ` tại ${site.payload.name}`
            : '';
        const start =
          typeof payload.startDate === 'string'
            ? new Date(payload.startDate)
            : null;
        const since =
          start && !Number.isNaN(start.getTime())
            ? ` từ ngày ${displayDate(toVnDateString(start))}`
            : '';
        const animal =
          payload.domain === 'LIVESTOCK' || payload.domain === 'AQUA';
        const action =
          payload.planned === true
            ? animal
              ? 'Dự kiến nuôi'
              : 'Dự kiến trồng'
            : animal
              ? 'Nuôi'
              : 'Trồng';
        lines.push(
          `${action} ${String(payload.speciesLabel ?? 'cây')}${place}${since}${areaText}${quantity}.`,
        );
      }
    } else if (draft.entityType === 'HOUSEHOLD_PROFILE') {
      lines.push(describeHouseholdDraft(draft));
    } else if (draft.entityType === 'FARM_PROFILE') {
      const name =
        typeof payload.displayName === 'string' ? payload.displayName : 'Vườn';
      const details: string[] = [];
      if (draft.operation === 'UPDATE') {
        if (typeof payload.displayName === 'string') {
          details.push(`tên ${payload.displayName}`);
        }
        if (typeof payload.communeCode === 'string') {
          details.push('địa bàn mới');
        }
      }
      if (typeof payload.areaM2 === 'number') {
        details.push(`${payload.areaM2} m²`);
      }
      if (typeof payload.soilType === 'string') {
        details.push(`đất ${payload.soilType.replace(/^đất\s+/iu, '')}`);
      }
      if (typeof payload.waterSource === 'string') {
        details.push(`nguồn nước ${payload.waterSource}`);
      }
      if (typeof payload.purpose === 'string') {
        details.push(`mục đích ${payload.purpose}`);
      }
      lines.push(
        draft.operation === 'UPDATE'
          ? `Cập nhật hồ sơ vườn${details.length ? `: ${details.join(', ')}` : ''}.`
          : `Lưu hồ sơ vườn ${name}${details.length ? ` (${details.join(', ')})` : ''}.`,
      );
      if (
        draft.operation === 'CREATE' &&
        draft.fieldProvenance.some(
          ({ path, source }) => path === 'communeCode' && source === 'context',
        )
      ) {
        lines.push(
          'Địa chỉ vườn mình lấy theo nhà bạn, vườn ở chỗ khác thì bạn nói nhé.',
        );
      }
    } else if (payload.intent === 'record_input_application') {
      const action =
        payload.eventType === 'fertilizing'
          ? 'bón phân'
          : payload.eventType === 'vaccination'
            ? 'tiêm'
            : 'phun thuốc';
      const productLabel =
        typeof payload.productText === 'string'
          ? payload.productText
          : typeof payload.productKey === 'string'
            ? payload.productKey
            : 'sản phẩm';
      const unitLabel =
        typeof payload.unitLabel === 'string'
          ? payload.unitLabel
          : 'nơi đã chọn';
      const quantity =
        typeof payload.quantity === 'string'
          ? ` (${payload.quantity.replace(/[a-z]+$/, (unit) => QUANTITY_UNIT_LABEL[unit] ?? unit)})`
          : '';
      // The waiting time differs between meat, eggs and milk.
      const output = OUTPUT_LABEL[String(payload.outputType)];
      lines.push(
        `Ghi nhận ${action} ${action === 'bón phân' ? productLabel.replace(/^phân /iu, '') : productLabel}${quantity} ngày ${displayDate(String(payload.appliedAt ?? '').slice(0, 10))} cho ${unitLabel}${output ? `, lấy ${output}` : ''}.`,
      );
    } else if (draft.entityType === 'CARE_PLAN') {
      const tasks = Array.isArray(payload.tasks) ? payload.tasks : [];
      const species =
        typeof payload.speciesLabel === 'string' ? payload.speciesLabel : 'cây';
      const first = tasks.length
        ? String(asRecord(tasks[0]).dueDate ?? '')
        : '';
      const last = tasks.length
        ? String(asRecord(tasks[tasks.length - 1]).dueDate ?? '')
        : '';
      lines.push(
        `Kế hoạch chăm sóc ${species}: ${tasks.length} việc${
          first && last ? ` (${first} → ${last})` : ''
        }.`,
      );
    } else if (draft.entityType === 'EVENT_LOG') {
      const eventType = String(payload.eventType ?? '');
      const occurredAtRaw =
        typeof payload.occurredAt === 'string' ? payload.occurredAt : '';
      const occurredAt = occurredAtRaw ? new Date(occurredAtRaw) : null;
      let when = '';
      if (occurredAt && !Number.isNaN(occurredAt.getTime())) {
        when =
          payload.timePrecision === 'EXACT'
            ? ` lúc ${formatVnDateTime(occurredAt)}`
            : ` ngày ${displayDate(toVnDateString(occurredAt))}`;
      } else if (occurredAtRaw) {
        when = ` ngày ${occurredAtRaw}`;
      }
      const task =
        typeof payload.careTaskLabel === 'string'
          ? ` Đánh dấu xong việc: ${payload.careTaskLabel}.`
          : '';
      if (payload.intent === 'record_harvest') {
        const facts = [
          typeof payload.quantity === 'number'
            ? `${payload.quantityApprox === true ? '~' : ''}${payload.quantity} ${String(payload.quantityUnit ?? '')}`
            : 'chưa có sản lượng',
          HARVEST_QUALITY_LABEL[String(payload.quality)]
            ? `chất lượng ${HARVEST_QUALITY_LABEL[String(payload.quality)]}`
            : '',
          HARVEST_PURPOSE_LABEL[String(payload.purpose)] ?? '',
          payload.finished === true ? 'kết thúc vụ này' : '',
        ].filter(Boolean);
        lines.push(
          `Thu hoạch ${String(payload.unitLabel ?? 'cây/con đã chọn')}${when}: ${facts.join(', ')}.${task}`,
        );
      } else {
        const unitLabel =
          typeof payload.unitLabel === 'string'
            ? payload.unitLabel
            : 'cây/nơi đã chọn';
        lines.push(
          `Ghi ${CARE_LABEL[eventType] ?? eventType} cho ${unitLabel}${when}.${task}`,
        );
      }
    }
  }
  const caution = drafts
    .flatMap((draft) => draft.warnings)
    .find(
      (warning) =>
        warning.startsWith(AREA_WARNING) || warning.startsWith(HARVEST_WARNING),
    );
  return lines.length > 0
    ? `Bạn xác nhận lưu: ${lines.join(' ')}${caution ? ` ${caution}` : ''}`
    : 'Bạn xác nhận lưu bản nháp này?';
}

export function carePlanUnitId(
  drafts: CaptureDraftInput[],
): string | undefined {
  const care = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
  const unitId = care?.payload.unitId;
  return typeof unitId === 'string' && unitId.trim() ? unitId : undefined;
}

const CORRECTION_CUE =
  /(?<!\p{L})(?:không phải|không đúng|chưa đúng|sai rồi|nói nhầm|nhầm rồi|mà là|phải là|đổi thành|sửa thành|sửa lại|à không(?!\s+có\s+gì)|ý tôi là|khong phai|ma la|doi thanh|sua thanh|sua lai|a khong(?!\s+co\s+gi)|y toi la)(?!\p{L})/iu;

/** "À nhầm cải ngọt": the slip is announced first, then put right. */
const SLIP =
  /^\s*(?:(?:à|ờ|ừ|ơ|ấy|ôi|a|o|u|oi)[\s,.]+)*(?:(?:tôi|mình|em|toi|minh)\s+)?(?:nói\s+|noi\s+)?(?:nhầm|nham)(?:\s+(?:rồi|roi|mất|mat))?(?!\p{L})[\s,.:]*/iu;
/** "Cải ngọt chứ không phải rau muống": the right value comes first. */
const RIGHT_FIRST =
  /^(.*?\p{L}.*?)(?:,\s*|\s+)(?:chứ\s+|chu\s+)?(?:không|khong)\s+(?:phải|phai)\s+\S/iu;

/** "Không phải, ba mươi mét": fixes what was just said. */
export function isCorrection(text: string): boolean {
  const value = text.normalize('NFC');
  return CORRECTION_CUE.test(value) || SLIP.test(value);
}

/** The new value: after "mà là", else after the comma, else the whole text. */
export function correctedPart(text: string): string {
  const value = text.normalize('NFC');
  const named =
    /(?<!\p{L})(?:(?:mà|ma|phải|phai)\s+(?:là|la)|(?:đổi|sửa|doi|sua)\s+(?:thành|thanh))\s+(.+)$/iu.exec(
      value,
    );
  if (!named && !isCorrection(value)) return text;
  const rest = named?.[1] ?? value.replace(SLIP, '');
  const first = RIGHT_FIRST.exec(rest)?.[1]?.trim();
  if (
    first &&
    !/^(?:(?:à|ờ|ừ|ơ|không|thôi|a|khong|thoi)[\s,]*)+$/iu.test(first)
  ) {
    return first;
  }
  if (rest !== value && rest.trim()) return rest.trim();
  const comma = /,\s+(.+)$/u.exec(value);
  return comma?.[1]?.trim() || text;
}

export function isAffirmativeReply(text: string): boolean {
  const normalized = normalizeText(text);
  if (!normalized) return false;
  if (/\b(khong|khong co|khong muon|chua|huy|thoi)\b/.test(normalized)) {
    return false;
  }
  return /\b(co|vang|ok|duoc|dong y|muon|khai bao|dung|phai|chinh xac)\b/.test(
    normalized,
  );
}

/** "Tôi chưa nghĩ ra tên", "bạn tự đặt giúp tôi": no name was given. */
export function declinesFarmName(text: string): boolean {
  const said = normalizeText(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return (
    /^(?:(?:da|a|u|oi|thoi|toi|minh|em|anh|chi|van|cung|thi) )*(?:chua (?:biet|co|dat|nghi)|khong (?:biet|co|can|nghi)|tuy(?: (?:ban|em|y))?$|(?:ten |dat )?(?:gi|sao) cung duoc|bo qua|khong$)/.test(
      said,
    ) ||
    // Accents matter here: "Từ Đạt" is a name, "tự đặt" is a request.
    /(?<!\p{L})(?:tự đặt|bạn đặt|(?:đặt|nghĩ|chọn)\s+(?:tên\s+)?(?:giúp|hộ|giùm|dùm|cho\s+(?:tôi|mình|em|anh|chị)))(?!\p{L})/u.test(
      text.normalize('NFC').toLowerCase(),
    )
  );
}

export function farmNameFromReply(text: string): string | null {
  const explicit = extractProfileSlots(text).slots.displayName;
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim();
  }
  const cleaned = text
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[.!?]+$/g, '')
    .trim();
  if (!cleaned) return null;
  // Not wanting to choose must not ask the same question forever; the name is
  // shown on the card and can still be changed there.
  if (declinesFarmName(cleaned)) return DEFAULT_FARM_NAME;
  if (/[,;:]/.test(cleaned)) {
    // "Vườn nhà, ở Hà Nội": the name comes first, the rest answers other slots.
    const first = cleaned.split(/[,;:]/)[0]?.trim() ?? '';
    return /^(?:vuon|trang trai|nong trai|trai|ao)\b(?!.*\d)/.test(
      normalizeText(first),
    )
      ? farmNameFromReply(first)
      : null;
  }
  const normalized = normalizeText(cleaned);
  // Facts about the garden told out of turn are not its name.
  if (
    /^(?:du kien|truoc day|truoc kia|da tung|chua|dat (?:thit|set|cat|phu sa|chua|phen|man|bazan))\b|\b(?:tuan|thang) (?:sau|toi|nay|truoc)\b|\b(?:ngay mai|hom nay|hom qua)\b/.test(
      normalized,
    )
  ) {
    return null;
  }
  if (/\b(o|tai|gan|thuoc)\b/.test(normalized)) return null;
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 8) return null;
  if (/^vuon cua (toi|minh|em|anh|chi|nha toi)\b/.test(normalized)) {
    return null;
  }
  return cleaned;
}

export function setProfileDraftField(
  draft: CaptureDraftInput,
  path: string,
  value: unknown,
  source: FieldProvenance['source'],
  status: FieldProvenance['status'],
  evidence?: { confidence?: number; rawValue?: unknown },
): void {
  const previous = draft.payload[path];
  if (draft.entityType === 'HOUSEHOLD_PROFILE') {
    invalidateHouseholdDependents(draft, path, previous, value);
  }
  draft.payload[path] = value;
  const existing = draft.fieldProvenance.find((entry) => entry.path === path);
  if (existing) {
    existing.value = value;
    existing.source = source;
    existing.status = status;
    if (evidence?.confidence !== undefined) {
      existing.confidence = evidence.confidence;
    }
    if (evidence?.rawValue !== undefined) {
      existing.rawValue = evidence.rawValue;
    }
  } else {
    draft.fieldProvenance.push({
      path,
      value,
      source,
      status,
      ...(evidence?.confidence !== undefined
        ? { confidence: evidence.confidence }
        : {}),
      ...(evidence?.rawValue !== undefined
        ? { rawValue: evidence.rawValue }
        : {}),
    });
  }
  if (
    draft.entityType === 'HOUSEHOLD_PROFILE' &&
    (path === 'provinceCode' || path === 'communeCode')
  ) {
    const hasProvince =
      typeof draft.payload.provinceCode === 'string' &&
      draft.payload.provinceCode.trim().length > 0;
    const hasCommune =
      typeof draft.payload.communeCode === 'string' &&
      draft.payload.communeCode.trim().length > 0;
    if (hasProvince && hasCommune) {
      draft.fieldProvenance = draft.fieldProvenance.filter(
        (entry) => entry.path !== 'householdLocation',
      );
    }
  }
}

export function setNestedValue(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const parts = path.split('.').filter(Boolean);
  const leaf = parts.at(-1);
  if (!leaf) return;
  let current = target;
  for (const key of parts.slice(0, -1)) {
    const next = current[key];
    if (typeof next !== 'object' || next === null || Array.isArray(next)) {
      const created: Record<string, unknown> = {};
      current[key] = created;
      current = created;
    } else {
      current = next as Record<string, unknown>;
    }
  }
  current[leaf] = value;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export function detectInputEventType(text: string): string {
  const normalized = normalizeText(text);
  if (/\b(tiem phong|tiem vac|vac xin|vaccine)\b/.test(normalized)) {
    return 'vaccination';
  }
  const rawLower = text.normalize('NFC').toLowerCase();
  const hasSprayCue =
    /\b(phun|thuoc tru|thuoc bao ve|hoa chat|thuoc sau)\b/.test(normalized);
  const hasFertilizerCue =
    /\b(?:bon phan|phan bon|bon lot|bon thuc|bon goc|bon la|bon voi)\b/.test(
      normalized,
    ) ||
    /\bbón\b/.test(rawLower) ||
    (!hasSprayCue && /\bbon\b/.test(normalized));
  return hasFertilizerCue ? 'fertilizing' : 'pesticide_application';
}

export function inferOutputTypeFromDomain(
  domain: string | undefined,
): string | undefined {
  if (domain === 'CROP') return 'PRODUCE';
  if (domain === 'AQUA') return 'AQUA';
  return undefined;
}

export function inferProductOutputType(
  product: { targetUses: Array<{ outputType: string }> } | null,
): string | undefined {
  if (!product) return undefined;
  const types = [...new Set(product.targetUses.map((use) => use.outputType))];
  return types.length === 1 ? types[0] : undefined;
}

/** Without accents "rưới" and "ruồi" read as "rưỡi"; then only a last word is. */
const HALF = /(?<!\p{L})rư[ỡở]i(?!\p{L})/iu;

export function parseQuantityFromText(raw: string): string | undefined {
  const text = spokenDecimals(raw);
  const normalized = normalizeText(
    // Without its accent "cân" is also "cần" and "cạn".
    text
      .normalize('NFC')
      .replace(/(?<!\p{L})(?:cân|ký|kí|ki lô|kilô)(?!\p{L})/giu, 'kg'),
  );
  const match = new RegExp(
    `\\b(${VI_NUMBER_TOKEN_SOURCE})\\s*(ml|lit|l|kg|gam|g|muong|nap|binh|goi|chai|bao)\\b(\\s+ruoi\\b)?`,
  ).exec(normalized);
  if (!match?.[1] || !match[2]) return undefined;
  const value = parseVietnameseNumber(match[1]);
  if (value === null || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  // "Bốn ký rưỡi": the half comes after the unit.
  const half =
    match[3] !== undefined &&
    (/[^ -~]/.test(text)
      ? HALF.test(text.normalize('NFC'))
      : /^\s*(?:[,.;!]|$)/.test(
          normalized.slice(match.index + match[0].length),
        ));
  return `${value + (half ? 0.5 : 0)} ${match[2]}`;
}

/** When finished work happened; null when no day is named or it is still ahead. */
export function parseAppliedAtFromText(
  text: string,
  now: Date,
): { value: string; at: Date; timePrecision: 'EXACT' | 'DAY' } | null {
  const normalized = normalizeText(text);
  const today = toVnDateString(now);
  let dateStr: string | null | undefined;
  if (/\b(?:hom|toi|sang|chieu|trua)\s+qua\b/.test(normalized)) {
    dateStr = toVnDateString(new Date(now.getTime() - DAY_MS));
  } else if (/\b(?:hom|toi|sang|chieu|trua)\s+kia\b/.test(normalized)) {
    // "Hôm kìa" is one day before "hôm kia".
    const days = /(?<!\p{L})kìa(?!\p{L})/iu.test(text.normalize('NFC')) ? 3 : 2;
    dateStr = toVnDateString(new Date(now.getTime() - days * DAY_MS));
  } else if (
    /\b(?:hom nay|toi nay|sang nay|chieu nay|trua nay|bay gio|vua)\b/.test(
      normalized,
    )
  ) {
    dateStr = toVnDateString(now);
  } else {
    const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
    if (iso?.[1]) {
      dateStr = iso[1];
    } else {
      const dmyPattern = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
      for (const dmy of normalized.matchAll(dmyPattern)) {
        if (!dmy[1] || !dmy[2]) continue;
        const hasYear = Boolean(dmy[3]);
        const start = dmy.index ?? 0;
        const after = normalized.slice(
          start + dmy[0].length,
          start + dmy[0].length + 20,
        );
        const before = normalized.slice(Math.max(0, start - 20), start);
        const followedByMeasure =
          /^\s*(?:binh|lit|l|ml|kg|gam|g|sao|cong|mau|ha|hecta|met|luong|con|chai|goi|bao|muong|nap|thia|phan|can|ngay|gio|tuan|thang|nam|tram)\b/.test(
            after,
          );
        const hasDateCue =
          /\b(?:ngay|hom|toi|sang|chieu|trua|vao|tu|den|thang)\b/.test(before);
        if (!hasYear && (followedByMeasure || !hasDateCue)) continue;
        const year = dmy[3];
        dateStr = year
          ? `${year.length === 2 ? `20${year}` : year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
          : yearlessDate(today, Number(dmy[1]), Number(dmy[2]));
        break;
      }
    }
  }
  if (!dateStr || dateStr > today) return null;
  const timeMatch =
    /\b(\d{1,2})\s*(?::|h(?![a-z])|gio(?![a-z]))\s*(\d{1,2})?/.exec(normalized);
  if (timeMatch?.[1]) {
    let hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
    const after = normalized.slice(
      (timeMatch.index ?? 0) + timeMatch[0].length,
    );
    const before = normalized.slice(
      Math.max(0, (timeMatch.index ?? 0) - 20),
      timeMatch.index,
    );
    const periodAfter = /^\s*(sang|trua|chieu|toi|dem)\b/.exec(after)?.[1];
    const rawLower = text.normalize('NFC').toLowerCase();
    const period =
      periodAfter ??
      (/\bchiều\b/.test(rawLower)
        ? 'chieu'
        : /\btối\b/.test(rawLower)
          ? 'toi'
          : /\btrưa\b/.test(rawLower)
            ? 'trua'
            : /(?:^|\s)đêm(?=\s|$)/.test(rawLower)
              ? 'dem'
              : /\b(chieu|trua|dem)\b/.exec(before)?.[1]);
    if (period === 'chieu' || period === 'toi') {
      if (hour > 0 && hour < 12) hour += 12;
    } else if (period === 'trua') {
      if (hour >= 1 && hour <= 3) hour += 12;
    } else if (period === 'dem') {
      if (hour >= 6 && hour < 12) hour += 12;
    }
    if (hour <= 23 && minute <= 59) {
      const value = `${dateStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      try {
        const parsed = parseSingleAppliedAt(value);
        return {
          value,
          at: parsed.appliedAt,
          timePrecision: 'EXACT',
        };
      } catch {
        return null;
      }
    }
  }
  try {
    const parsed = parseSingleAppliedAt(dateStr);
    return { value: dateStr, at: parsed.appliedAt, timePrecision: 'DAY' };
  } catch {
    return null;
  }
}

/** The day something was planted, or null when the sentence names no day. */
export function pastDateFromText(text: string, now: Date): string | null {
  // "Nửa tháng trước" is not a month ago.
  if (/(?<!\p{L})nửa\s+(?:tuần|tháng|năm)/iu.test(text.normalize('NFC'))) {
    return null;
  }
  // Without its accent, "từ tuần trước" reads as "tư (4) tuần trước".
  const normalized = normalizeText(
    text.normalize('NFC').replace(/(?<!\p{L})từ(?!\p{L})/giu, ' '),
  );
  // "Thứ hai tuần trước" and "mùng 3 tháng trước" are not two weeks or three
  // months ago; no day is better than the wrong one.
  if (
    new RegExp(
      `\\b(?:(?:thu|mung|mong|ngay)\\s+(?:${VI_NUMBER_TOKEN_SOURCE})|chu\\s+nhat)\\s+(?:tuan|thang)\\s+truoc\\b`,
    ).test(normalized)
  ) {
    return null;
  }
  const today = toVnDateString(now);
  const ago = new RegExp(
    `\\b(?:(?:cach day|duoc)\\s+(${VI_NUMBER_TOKEN_SOURCE})\\s*(ngay|tuan|thang)(?!\\s*tuoi)|(${VI_NUMBER_TOKEN_SOURCE})\\s*(ngay|tuan|thang)\\s+truoc)\\b`,
  ).exec(normalized);
  const amount = ago && parseVietnameseNumber(ago[1] ?? ago[3] ?? '');
  const unit = ago?.[2] ?? ago?.[4];
  const back =
    amount && Number.isInteger(amount) && unit
      ? { amount, unit }
      : /\btuan truoc\b/.test(normalized)
        ? { amount: 1, unit: 'tuan' }
        : /\bthang truoc\b/.test(normalized)
          ? { amount: 1, unit: 'thang' }
          : null;
  if (back) {
    // ponytail: a spoken month counts as 30 days; the card shows the date to fix.
    const days = { ngay: 1, tuan: 7, thang: 30 }[back.unit] ?? 1;
    return addDaysToDateString(today, -back.amount * days);
  }
  // "ngày 15 tháng 12" reads the same as "ngày 15/12".
  const digits = digitsInSpokenDates(normalized);
  const numeric = (digits === normalized ? text : digits).replace(
    /(\d{1,2})\s+th[áa]ng\s+(\d{1,2})(?:\s+năm\s+(\d{4}))?/giu,
    (_, day, month, year) => `${day}/${month}${year ? `/${year}` : ''}`,
  );
  const applied = parseAppliedAtFromText(numeric, now);
  return applied ? toVnDateString(applied.at) : null;
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
