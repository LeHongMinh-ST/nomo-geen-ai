import type { EntityDraft } from '@prisma/client';
import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../shared/context/capture-draft.js';
import {
  HOUSEHOLD_GOAL_CODES,
  householdGoalLabel,
  SENSITIVE_GROUP_CODES,
  sensitiveGroupLabel,
} from '../../../shared/household-profile.js';
import { normalizeText } from '../../../shared/text/text.util.js';

import type { ExtractedIntent } from '../../ai-gateway/domain/ai.ports.js';
import {
  DAY_MS,
  parseSingleAppliedAt,
  toVnDateString,
} from '../../safety-decision/domain/safety-time.js';
import type {
  CaptureIntentCode,
  CaptureSessionContext,
} from '../domain/capture.types.js';

type DbDraft = EntityDraft;

export interface BuildContext {
  text: string;
  item: ExtractedIntent;
  intent: CaptureIntentCode;
  source: 'user_voice' | 'user_text' | 'user_chip';
  confidence: number;
  sessionContext: CaptureSessionContext;
  householdId: string;
  modality: 'TEXT' | 'VOICE' | 'CHIP';
  units: Array<{
    id: string;
    speciesLabel: string;
    siteId: string;
    domain: string;
    site: { id: string; name: string; type: string };
  }>;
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

export const CARE_LABEL: Record<string, string> = {
  watering: 'tưới nước',
  weeding: 'làm cỏ',
  pruning: 'tỉa cành/lá',
  manual_pest_removal: 'bắt sâu thủ công',
  observation: 'quan sát',
};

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

export function describeDrafts(drafts: CaptureDraftInput[]): string {
  const lines: string[] = [];
  for (const draft of drafts) {
    const payload = draft.payload;
    if (payload.intent === 'create_crop_planting') {
      if (draft.entityType === 'PRODUCTION_UNIT') {
        lines.push(
          `Trồng ${String(payload.speciesLabel ?? 'cây')} tại khu vực đã chọn${
            typeof payload.areaM2 === 'number' ? ` (${payload.areaM2} m²)` : ''
          }.`,
        );
      }
    } else if (draft.entityType === 'HOUSEHOLD_PROFILE') {
      const details: string[] = [];
      if (
        typeof payload.displayName === 'string' &&
        payload.displayName.trim()
      ) {
        details.push(`họ tên ${payload.displayName.trim()}`);
      }
      if (
        typeof payload.provinceCode === 'string' &&
        typeof payload.communeCode === 'string'
      ) {
        details.push(`địa bàn ${payload.provinceCode}/${payload.communeCode}`);
      }
      if (Array.isArray(payload.goals) && payload.goals.length > 0) {
        details.push(
          `mục tiêu ${payload.goals.map((goal) => householdGoalLabel(String(goal)).toLowerCase()).join(', ')}`,
        );
      }
      if (
        Array.isArray(payload.sensitiveGroups) &&
        payload.sensitiveGroups.length > 0
      ) {
        details.push(
          `nhóm cần chú ý ${payload.sensitiveGroups.map((group) => sensitiveGroupLabel(String(group)).toLowerCase()).join(', ')}`,
        );
      }
      lines.push(
        `Cập nhật hồ sơ hộ${details.length ? `: ${details.join(', ')}` : ''}.`,
      );
    } else if (draft.entityType === 'FARM_PROFILE') {
      const name =
        typeof payload.displayName === 'string' ? payload.displayName : 'Vườn';
      const details: string[] = [];
      if (typeof payload.areaM2 === 'number') {
        details.push(`${payload.areaM2} m²`);
      }
      if (typeof payload.soilType === 'string') {
        details.push(`đất ${payload.soilType}`);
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
    } else if (payload.intent === 'record_input_application') {
      const action =
        String(payload.eventType) === 'fertilizing' ? 'bón phân' : 'phun thuốc';
      const productLabel =
        typeof payload.productText === 'string'
          ? payload.productText
          : typeof payload.productKey === 'string'
            ? payload.productKey
            : 'sản phẩm';
      lines.push(
        `Ghi nhận ${action} ${productLabel} lúc ${String(payload.appliedAt ?? '')} cho đơn vị đã chọn (${String(payload.outputType ?? '')}).`,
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
      lines.push(
        `Ghi ${CARE_LABEL[eventType] ?? eventType} cho cây/khu vực đã chọn.`,
      );
    }
  }
  return lines.length > 0
    ? `Bạn xác nhận lưu: ${lines.join(' ')}`
    : 'Bạn xác nhận lưu bản nháp này?';
}

export function carePlanUnitId(
  drafts: CaptureDraftInput[],
): string | undefined {
  const care = drafts.find((draft) => draft.entityType === 'CARE_PLAN');
  const unitId = care?.payload.unitId;
  return typeof unitId === 'string' && unitId.trim() ? unitId : undefined;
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

export function farmNameFromReply(text: string): string | null {
  const explicit = profileSlotsFromText(text).displayName;
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim();
  }
  const cleaned = text
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[.!?]+$/g, '')
    .trim();
  if (!cleaned) return null;
  if (/[,;:]/.test(cleaned)) return null;
  const normalized = normalizeText(cleaned);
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
): void {
  draft.payload[path] = value;
  const existing = draft.fieldProvenance.find((entry) => entry.path === path);
  if (existing) {
    existing.value = value;
    existing.source = source;
    existing.status = status;
  } else {
    draft.fieldProvenance.push({ path, value, source, status });
  }
}

export function profileSlotsFromText(text: string): Record<string, unknown> {
  const slots: Record<string, unknown> = {};
  const area = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong|mét vuông)/i.exec(text);
  if (area?.[1]) {
    const value = Number(area[1].replace(',', '.'));
    if (Number.isFinite(value) && value > 0) slots.areaM2 = value;
  }
  const soil =
    /(đất thịt|dat thit|đất sét|dat set|đất cát|dat cat|đất phù sa|dat phu sa|đất bazan|dat bazan|đất mặn|dat man|đất phèn|dat phen)/i.exec(
      text,
    );
  if (soil?.[1]) slots.soilType = soil[1].toLowerCase();
  const water =
    /(giếng khoan|gieng khoan|nước ao|nuoc ao|nước mưa|nuoc mua|nước máy|nuoc may|kênh mương|kenh muong|sông suối|song suoi)/i.exec(
      text,
    );
  if (water?.[1]) slots.waterSource = water[1].toLowerCase();
  const purpose =
    /(trồng rau|trong rau|trồng ăn trái|trong an trai|trồng hoa|trong hoa|nuôi cá|nuoi ca|chăn nuôi|chan nuoi|tự cung tự cấp|tu cung tu cap)/i.exec(
      text,
    );
  if (purpose?.[1]) slots.purpose = purpose[1].toLowerCase();
  const nameMatch =
    /(?:tên\s+(?:hồ\s+sơ\s+)?vườn|đặt\s+tên(?:\s+vườn)?)\s*(?:là|:)?\s*([^,.;\n]+)/i.exec(
      text,
    );
  if (nameMatch?.[1]) {
    const name = nameMatch[1].trim();
    if (name && normalizeText(name).length >= 2) {
      slots.displayName = name;
    }
  }
  return slots;
}

export function householdSlotsFromText(text: string): Record<string, unknown> {
  const slots: Record<string, unknown> = {};
  const normalized = normalizeText(text);
  const goals: string[] = [];
  if (/(ban ra thi truong|ban ra cho|thuong mai|ban hang)/.test(normalized)) {
    goals.push(HOUSEHOLD_GOAL_CODES.marketSale);
  }
  if (/(tu cung tu cap|gia dinh an|cho gia dinh|tu an)/.test(normalized)) {
    goals.push(HOUSEHOLD_GOAL_CODES.familyFood);
  }
  if (/(san xuat an toan|vietgap|huu co|an toan thuc pham)/.test(normalized)) {
    goals.push(HOUSEHOLD_GOAL_CODES.safeProduce);
  }
  if (/(tiet kiem chi phi|giam chi phi|tiet kiem)/.test(normalized)) {
    goals.push(HOUSEHOLD_GOAL_CODES.costSaving);
  }
  if (goals.length > 0) slots.goals = [...new Set(goals)];
  const groups: string[] = [];
  if (
    /(tre nho|tre em|con nho|co tre)/.test(normalized) &&
    !/(khong co tre|khong tre|chua co tre)/.test(normalized)
  ) {
    groups.push(SENSITIVE_GROUP_CODES.children);
  }
  if (
    /(nguoi cao tuoi|ong ba|co ong ba)/.test(normalized) &&
    !/(khong co nguoi cao tuoi|khong co ong ba|khong ong ba)/.test(normalized)
  ) {
    groups.push(SENSITIVE_GROUP_CODES.elderly);
  }
  if (
    /(mang thai|co bau|phu nu mang thai)/.test(normalized) &&
    !/(khong mang thai|khong co bau|chua mang thai)/.test(normalized)
  ) {
    groups.push(SENSITIVE_GROUP_CODES.pregnant);
  }
  if (groups.length > 0) slots.sensitiveGroups = [...new Set(groups)];
  const nameMatch =
    /(?:sua\s+)?(?:ho\s+ten|ho\s+va\s+ten|ten\s+(?:toi|ho|nguoi dung|ca nhan)|ten)\s*(?:la|thanh|:|=)\s*([^,.;\n]+)/i.exec(
      text,
    );
  if (nameMatch?.[1]) {
    const candidate = nameMatch[1].trim();
    if (
      candidate &&
      normalizeText(candidate).length >= 2 &&
      !/\bv[uư][oơ]n\b/i.test(candidate)
    ) {
      slots.displayName = candidate;
    }
  }
  return slots;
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

export function detectInputEventType(normalizedText: string): string {
  if (/\b(tiem phong|tiem vac|vac xin|vaccine)\b/.test(normalizedText)) {
    return 'vaccination';
  }
  return /\b(bon phan|phan bon|bon)\b/.test(normalizedText)
    ? 'fertilizing'
    : 'pesticide_application';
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

export function parseQuantityFromText(
  normalizedText: string,
): string | undefined {
  const match = /(\d+(?:[.,]\d+)?)\s*(ml|lit|l|kg|g|gam|muong|nap|binh)\b/.exec(
    normalizedText,
  );
  if (!match?.[1] || !match[2]) return undefined;
  return `${match[1].replace(',', '.')} ${match[2]}`;
}

export function parseAppliedAtFromText(
  text: string,
  now: Date,
): { value: string; at: Date; timePrecision: 'EXACT' | 'DAY' } | null {
  const normalized = normalizeText(text);
  let dateStr: string | undefined;
  if (/\bhom qua\b/.test(normalized)) {
    dateStr = toVnDateString(new Date(now.getTime() - DAY_MS));
  } else if (
    /\b(hom nay|toi nay|sang nay|chieu nay|bay gio)\b/.test(normalized)
  ) {
    dateStr = toVnDateString(now);
  } else {
    const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
    if (iso?.[1]) {
      dateStr = iso[1];
    } else {
      const dmy = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
      if (dmy?.[1] && dmy[2]) {
        const day = dmy[1].padStart(2, '0');
        const month = dmy[2].padStart(2, '0');
        let year = dmy[3]
          ? dmy[3].length === 2
            ? `20${dmy[3]}`
            : dmy[3]
          : toVnDateString(now).slice(0, 4);
        const candidate = `${year}-${month}-${day}`;
        const parsed = new Date(`${candidate}T00:00:00+07:00`);
        if (
          !Number.isNaN(parsed.getTime()) &&
          parsed.getTime() > now.getTime() + DAY_MS
        ) {
          year = String(Number(year) - 1);
        }
        dateStr = `${year}-${month}-${day}`;
      }
    }
  }
  if (!dateStr) return null;
  const timeMatch = /\b(\d{1,2})(?::|h|gio)\s*(\d{1,2})?\b/.exec(normalized);
  if (timeMatch?.[1]) {
    const hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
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

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}
