import type { MessageModality } from '@prisma/client';
import type { IntentExtractionResult } from '../../../platform/ai-gateway/domain/ai.ports.js';
import {
  type IntentMode,
  isCanonicalIntent,
  isIntentMode,
} from '../../../platform/ai-gateway/domain/intent.js';
import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import {
  householdGoalLabel,
  sensitiveGroupLabel,
} from '../../../shared/household/household-profile.js';
import { displayDate } from '../../../shared/text/display-date.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import { toVietnamDateString } from '../../../shared/time/vietnam-time.js';
import type { DiagnosisFocus } from '../../advisory/application/advisory.service.js';
import type { TurnCharge } from '../../billing/domain/quota.types.js';
import { isAllowedIntent } from '../../capture/domain/draft-validator.js';
import { SPECIES_SEED } from '../../knowledge/domain/species-catalog.js';
import { matchSpecies } from '../../knowledge/domain/species-matcher.js';
import {
  ASSISTANT_POLICY_VERSION,
  type AssistantAnswer,
  type AssistantAnswerKind,
  type AssistantResponse,
  type AssistantScreenContext,
  type SendAssistantMessageInput,
} from '../domain/assistant.types.js';
import type {
  FollowUpState,
  ResolvedFollowUp,
  SessionContext,
} from '../domain/follow-up.js';
import type { GardenCheckState } from './garden-check.js';

export function answerHouseholdDataQuestion(
  text: string,
  snapshot: ContextSnapshot,
): {
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
} | null {
  const normalized = normalizeText(text);
  if (
    /\b(?:xu ly|the nao|lam sao|nhu the nao|nen|bi sau|bi benh|bi chua|phong tru|tri benh|cham soc|bon phan|thu hoach)\b/.test(
      normalized,
    )
  ) {
    return null;
  }
  const household = snapshot.household;
  const farm = snapshot.farm;
  const isAreaQuestion =
    /\b(?:dien tich (?:cua )?(?:vuon|ho so|manh vuon|khu vuon|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la )?(?:gi|bao nhieu(?: m2|m²|met vuong)?)|(?:vuon|khu vuon|manh vuon)(?: nha)? (?:toi|minh|em)(?: rong| co dien tich)? (?:la )?bao nhieu(?: m2|m²|met vuong)?|bao nhieu (?:m2|m²|met vuong)(?![a-z0-9])|rong bao nhieu(?: m2|m²| met vuong)?)\b/.test(
      normalized,
    );
  const isGroupQuestion =
    /\b((?:nha )?(?:toi|minh) co (?:tre|tre nho|tre em|con nho|nguoi cao tuoi|ong ba|phu nu mang thai|ba bau|ai can chu y)|co (?:tre nho|nguoi cao tuoi|phu nu mang thai) khong|nhom can chu y(?: cua (?:toi|ho|gia dinh))?|nhom nao can chu y)\b/.test(
      normalized,
    );
  const isGoalQuestion =
    /\b(?:muc tieu(?: hien tai)?(?: cua)? (?:toi|minh|ho|gia dinh|san xuat)(?: hien tai)? (?:la|gom) (?:gi|nhung gi)|toi dang theo duoi muc tieu (?:gi|nao))\b/.test(
      normalized,
    );
  const isCropQuestion =
    /\b(?:(?:toi|minh|nha toi|vuon (?:nha )?toi) (?:dang )?(?:trong|nuoi) (?:gi|nhung gi|con gi|loai gi|nhung loai gi)|(?:cay trong|vat nuoi) cua (?:toi|minh|ho) (?:la|gom|co) (?:gi|nhung gi|nhung loai gi|loai gi|con gi)|don vi san xuat(?: cua (?:toi|minh|ho))? (?:la|gom|co) (?:gi|nhung gi|nhung loai gi))\b/.test(
      normalized,
    );
  const isLocationQuestion =
    /\b((?:toi|minh|nha toi) o (?:dau|tinh nao|xa nao|thanh pho nao)|dia ban(?: cua)? (?:toi|ho|gia dinh)|vi tri(?: cua)? (?:toi|ho|vuon)|dia chi(?: cua)? (?:toi|ho|gia dinh))\b/.test(
      normalized,
    );
  const isFarmNameQuestion =
    /\bten (?:vuon|khu vuon|manh vuon|ho so vuon)(?: cua (?:toi|minh|ho))? (?:la )?(?:gi|ten la gi|la gi)\b|\bvuon (?:nha )?(?:toi|minh) ten (?:la )?gi\b/.test(
      normalized,
    );
  const isHouseholdNameQuestion =
    /\bten (?:ho|gia dinh|nguoi dung)(?: cua (?:toi|ho|gia dinh))? (?:la )?gi\b|\btoi ten (?:la )?gi\b|\bho ten (?:cua )?toi (?:la )?gi\b/.test(
      normalized,
    );
  const isSoilQuestion =
    /\b(?:(?:loai dat|chat dat|dat trong|dat) (?:cua )?(?:vuon|ho so|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|thuoc) (?:loai )?(?:dat )?(?:gi|nao)|vuon(?: nha)? (?:toi|minh)(?: dang)? (?:trong(?: tren)? |la )?(?:loai )?dat (?:gi|nao))\b/.test(
      normalized,
    );
  const isWaterQuestion =
    /\b(?:nguon nuoc(?: tuoi)?(?: cua)? (?:vuon|ho so|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|lay tu|den tu) (?:dau|gi|nao)|nuoc tuoi (?:cua )?(?:vuon|toi|minh|ho)(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|lay tu|den tu) (?:gi|nao|dau)|vuon(?: nha)? (?:toi|minh)(?: dang)? (?:lay nuoc|tuoi nuoc|dung nguon nuoc)(?: tu)? (?:dau|gi|nao))\b/.test(
      normalized,
    );
  const isFarmPurposeQuestion =
    /\b(?:muc dich (?:san xuat|trong trot|trong rau|canh tac)?(?: cua)? (?:vuon|ho so|(?:toi|minh|ho))(?:(?: cua)? (?:nha )?(?:toi|minh|ho))? (?:la|dung de|de) (?:gi|nao)|vuon(?: nha)? (?:toi|minh)(?: dang)? (?:trong|canh tac) (?:de )?lam gi)\b/.test(
      normalized,
    );
  if (
    !isAreaQuestion &&
    !isGroupQuestion &&
    !isGoalQuestion &&
    !isCropQuestion &&
    !isLocationQuestion &&
    !isFarmNameQuestion &&
    !isHouseholdNameQuestion &&
    !isSoilQuestion &&
    !isWaterQuestion &&
    !isFarmPurposeQuestion
  ) {
    return null;
  }
  const fallback = (field: string) => ({
    core: {
      kind: 'ANSWER' as const,
      policyVersion: ASSISTANT_POLICY_VERSION,
      answer: {
        text: `Mình chưa có thông tin ${field} trong hồ sơ hộ. Bạn có thể nói để mình bổ sung trước khi cần dùng nhé.`,
        citations: [],
        answerKind: 'FALLBACK' as const,
      },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-household-data.v1',
    kbVersion: 'household:profile',
  });
  const grounded = (
    message: string,
    fields: string[],
  ): {
    core: CoreAnswer;
    modelVersion: string;
    promptVersion: string;
    kbVersion: string;
  } => ({
    core: {
      kind: 'ANSWER',
      policyVersion: ASSISTANT_POLICY_VERSION,
      answer: {
        text: message,
        citations: [
          {
            source: 'household_profile',
            type: 'HOUSEHOLD',
            id: household.householdId,
            fields,
          },
        ],
        answerKind: 'GROUNDED',
      },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-household-data.v1',
    kbVersion: 'household:profile',
  });
  if (isAreaQuestion) {
    const area = snapshot.farm?.areaM2;
    if (typeof area !== 'number') return fallback('diện tích vườn');
    return grounded(`Theo hồ sơ vườn, diện tích là ${area} m².`, [
      'farm.areaM2',
    ]);
  }
  if (isGroupQuestion) {
    const groups = household.sensitiveGroups;
    if (!Array.isArray(groups) || groups.length === 0) {
      return fallback('nhóm người cần chú ý');
    }
    return grounded(
      `Trong hồ sơ hộ, nhóm cần chú ý gồm: ${groups.map((group) => sensitiveGroupLabel(String(group)).toLowerCase()).join(', ')}.`,
      ['household.sensitiveGroups'],
    );
  }
  if (isGoalQuestion) {
    const goals = household.goals;
    if (!Array.isArray(goals) || goals.length === 0)
      return fallback('mục tiêu sản xuất');
    return grounded(
      `Mục tiêu hiện tại của hộ là: ${goals.map((goal) => householdGoalLabel(String(goal)).toLowerCase()).join(', ')}.`,
      ['household.goals'],
    );
  }
  if (isCropQuestion) {
    if (snapshot.units.length === 0)
      return fallback('cây trồng/vật nuôi đang sản xuất');
    return grounded(
      describeGardenUnits(text, snapshot) ??
        `Hồ sơ đang ghi nhận: ${snapshot.units.map((unit) => unit.speciesLabel).join(', ')}.`,
      ['units'],
    );
  }
  if (isLocationQuestion) {
    if (!household.provinceCode || !household.communeCode) {
      return fallback('địa bàn');
    }
    return grounded(
      `Địa bàn trong hồ sơ hộ đang ghi nhận mã xã ${household.communeCode}, tỉnh ${household.provinceCode}.`,
      ['household.provinceCode', 'household.communeCode'],
    );
  }
  if (isFarmNameQuestion) {
    if (!farm?.displayName) return fallback('tên vườn');
    return grounded(`Tên vườn trong hồ sơ là ${farm.displayName}.`, [
      'farm.displayName',
    ]);
  }
  if (isHouseholdNameQuestion) {
    if (!household.displayName) return fallback('tên hộ');
    return grounded(`Tên hộ trong hồ sơ là ${household.displayName}.`, [
      'household.displayName',
    ]);
  }
  if (isSoilQuestion) {
    if (!farm?.soilType) return fallback('loại đất vườn');
    return grounded(`Theo hồ sơ vườn, loại đất là ${farm.soilType}.`, [
      'farm.soilType',
    ]);
  }
  if (isWaterQuestion) {
    if (!farm?.waterSource) return fallback('nguồn nước vườn');
    return grounded(`Theo hồ sơ vườn, nguồn nước là ${farm.waterSource}.`, [
      'farm.waterSource',
    ]);
  }
  if (isFarmPurposeQuestion) {
    if (!farm?.purpose) return fallback('mục đích sản xuất của vườn');
    return grounded(`Theo hồ sơ vườn, mục đích sản xuất là ${farm.purpose}.`, [
      'farm.purpose',
    ]);
  }
  return null;
}

/** Longer lists are read aloud too; the garden screen shows them all. */
const MAX_SPOKEN_UNITS = 6;
const ABOUT_UNITS =
  /\b(?:trong|nuoi|tha|cay|con|dan|giong|ngay|tuoi|chuong|ao|luong|ruong|may|co gi|nhung gi)\b/;

function isAnimal(unit: ContextSnapshot['units'][number]): boolean {
  return /^(?:LIVESTOCK|AQUA)_/.test(unit.speciesId ?? '');
}

/**
 * Every fact the garden holds about the crops and animals asked about. The
 * planner already decided the question is about the garden, so nothing here
 * depends on how it was worded.
 */
export function describeGardenUnits(
  text: string,
  snapshot: ContextSnapshot,
  today: string = toVietnamDateString(),
): string | null {
  const active = snapshot.units.filter((unit) => unit.status === 'ACTIVE');
  const species = matchSpecies(
    text,
    SPECIES_SEED.map((item) => ({
      ...item,
      isGeneric: item.isGeneric ?? false,
    })),
  );
  const asked = active.filter(
    (unit) =>
      namesUnit(text, unit) ||
      species.some((match) => match.species.code === unit.speciesId),
  );
  const said = normalizeText(text);
  if (asked.length === 0 && !ABOUT_UNITS.test(said)) return null;
  if (active.length === 0) return null;
  // "Trồng những cây gì" leaves the chickens out, "nuôi con gì" the beds.
  const crops = /\b(?:trong|cay|luong|ruong)\b/.test(said);
  const animals = /\b(?:nuoi|con|chuong|ao)\b/.test(said);
  const sameKind = active.filter(
    (unit) => crops === animals || isAnimal(unit) === animals,
  );
  const shown =
    asked.length > 0 ? asked : sameKind.length > 0 ? sameKind : active;
  const lines = shown.slice(0, MAX_SPOKEN_UNITS).map((unit) => {
    const animal = isAnimal(unit);
    const site = snapshot.sites.find((item) => item.id === unit.siteId)?.name;
    const start = toVietnamDateString(new Date(unit.startDate));
    const days = Math.round((Date.parse(today) - Date.parse(start)) / 86400000);
    const verb = animal ? 'nuôi' : 'trồng';
    const facts = [
      unit.stockCount ? `${unit.stockCount} con` : '',
      unit.plantCount ? `${unit.plantCount} cây` : '',
      unit.areaM2 ? `${unit.areaM2} m²` : '',
      days < 0
        ? `dự kiến ${verb} ngày ${displayDate(start)}`
        : `${verb} được ${days} ngày (từ ${displayDate(start)})`,
      animal && !unit.stockCount ? 'chưa ghi số con' : '',
    ].filter(Boolean);
    return `${unit.speciesLabel}${site ? ` ở ${site}` : ''}: ${facts.join(', ')}`;
  });
  const lead =
    asked.length === 0 && species.length > 0
      ? 'Hồ sơ chưa ghi cây hay con bạn hỏi. Đang có'
      : 'Hồ sơ đang ghi';
  const more = shown.length - lines.length;
  return `${lead}: ${lines.join('; ')}${more > 0 ? `; và ${more} nơi khác` : ''}.`;
}

/**
 * The planner already decided this is about the household's own records, so
 * the reply always says what they hold instead of "no such information".
 */
export function describeGarden(
  text: string,
  snapshot: ContextSnapshot,
  today?: string,
): { text: string; answerKind: 'GROUNDED' | 'FALLBACK' } {
  const asked = describeGardenUnits(text, snapshot, today);
  if (asked) return { text: asked, answerKind: 'GROUNDED' };
  const { farm } = snapshot;
  const facts = [
    farm?.areaM2 ? `diện tích ${farm.areaM2} m²` : '',
    farm?.soilType ? `loại đất ${farm.soilType}` : '',
    farm?.waterSource ? `nguồn nước ${farm.waterSource}` : '',
    farm?.purpose ? `mục đích ${farm.purpose}` : '',
  ].filter(Boolean);
  const about = facts.length > 0 ? ` Về vườn: ${facts.join(', ')}.` : '';
  const units = describeGardenUnits('nhà tôi có những gì', snapshot, today);
  if (!units) {
    return {
      text: `Hồ sơ của bạn chưa ghi cây hay con nào đang trồng, đang nuôi.${about} Bạn nói ví dụ "tôi nuôi 50 con gà từ đầu tháng" để mình ghi vào hồ sơ nhé.`,
      answerKind: 'FALLBACK',
    };
  }
  const general = /\b(?:thong tin|ho so|tong quan|vuon)\b/.test(
    normalizeText(text),
  );
  return {
    text: `${general ? '' : 'Mình chưa thấy đúng mục bạn hỏi. '}${units}${about}`,
    answerKind: general ? 'GROUNDED' : 'FALLBACK',
  };
}

export interface RouteInput {
  actor: AuthenticatedActor;
  conversationId: string;
  text: string;
  modality: MessageModality;
  snapshot: ContextSnapshot;
  extraction: IntentExtractionResult;
  primaryIntent: string;
  screenContext?: AssistantScreenContext;
  captureSessionId?: string;
  requestedUnitId?: string;
  requestedSiteId?: string;
  /** Checked text of an advisory answer while it is being written. */
  onPartial?: (text: string) => void;
  session: SessionContext;
  followUp: ResolvedFollowUp | null;
  charge?: TurnCharge;
}

export const AI_DAILY_LIMIT_ANSWER =
  'Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.';

export interface RoutedAnswer {
  core: CoreAnswer;
  modelVersion: string;
  promptVersion: string;
  kbVersion: string;
  followUp?: FollowUpState;
  gardenCheck?: GardenCheckState;
}

export function gardenCheckClarify(
  question: string,
  options: Array<{ value: string; label: string }>,
  gardenCheck: GardenCheckState,
): RoutedAnswer {
  return { ...followUpClarify(question, options), gardenCheck };
}

export function askWhichUnit(
  check: GardenCheckState,
  choices: Array<{ value: string; label: string }>,
): RoutedAnswer {
  return gardenCheckClarify(
    'Bạn đang hỏi về cây trồng hay vật nuôi nào?',
    choices,
    {
      ...check,
      awaiting: 'UNIT',
    },
  );
}

/** The only crop is used for harvest questions, but not for "trồng" another. */
export function namesUnit(
  text: string,
  unit: { speciesLabel: string },
): boolean {
  return Boolean(
    matchCareUnitByText(
      [{ speciesLabel: unit.speciesLabel, site: { name: '' } }],
      text,
    ),
  );
}

export interface AdvisoryRequest {
  actor: AuthenticatedActor;
  conversationId: string;
  question: string;
  diagnosis?: DiagnosisFocus;
  screenContext?: AssistantScreenContext;
  snapshot: ContextSnapshot;
  captureSessionId?: string;
  requestedUnitId?: string;
  requestedSiteId?: string;
  /** Checked text of an advisory answer while it is being written. */
  onPartial?: (text: string) => void;
  charge?: TurnCharge;
  /** Set by the planner's read_weather tool. */
  weather?: boolean;
  /** Planner already chose search_knowledge; do not infer weather again. */
  skipWeatherDetection?: boolean;
  /** The caller repeats the question of the open draft itself. */
  skipDraftReminder?: boolean;
}

export function askExtraction(
  text: string,
  promptVersion: string,
): IntentExtractionResult {
  return {
    mode: 'ASK',
    confidence: 1,
    items: [
      {
        intent: 'ask_question',
        slots: { rawText: text },
        confidence: 1,
        rawQuote: text,
      },
    ],
    modelVersion: 'policy.v1',
    promptVersion,
  };
}

export function followUpClarify(
  question: string,
  options: Array<{ value: string; label: string }> = [],
  followUp?: FollowUpState,
) {
  return {
    core: {
      kind: 'CLARIFY' as const,
      policyVersion: ASSISTANT_POLICY_VERSION,
      clarification: { question, options },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-follow-up.v1',
    kbVersion: 'none',
    ...(followUp ? { followUp } : {}),
  };
}

export interface CoreAnswer {
  kind: AssistantResponse['kind'];
  policyVersion: string;
  answer?: AssistantAnswer;
  readAnswer?: AssistantAnswer;
  clarification?: AssistantResponse['clarification'];
  captureSessionId?: string;
  draftVersion?: number;
  blockedReason?: string;
}

export function stripUseNowTrigger(text: string): {
  triggered: boolean;
  question: string;
} {
  if (!/^dung ngay\b/.test(normalizeText(text))) {
    return { triggered: false, question: text };
  }
  const stripped = text.replace(/^\s*\S+\s+\S+\s*[:\-–]?\s*/u, '').trim();
  return { triggered: true, question: stripped || text };
}

export function isUseNowSkipReply(text: string): boolean {
  return /\b(tra loi luon|bo qua|de sau|khong biet|chua biet|khong ro|chua ro)\b/.test(
    normalizeText(text),
  );
}

export function mentionsSpecies(text: string): boolean {
  const normalized = normalizeText(text);
  return SPECIES_SEED.some((species) =>
    [species.name, ...species.aliases].some((label) => {
      const needle = normalizeText(label);
      return (
        needle.length > 0 &&
        new RegExp(
          `(?:^|[^a-z0-9])${escapeRegExp(needle)}(?:$|[^a-z0-9])`,
        ).test(normalized)
      );
    }),
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function resolveModality(
  input: SendAssistantMessageInput,
): MessageModality {
  if (input.modality === 'VOICE') return 'VOICE';
  if (input.modality === 'CHIP') return 'CHIP';
  if (input.modality === 'TEXT') return 'TEXT';
  return input.transcript && !input.text ? 'VOICE' : 'TEXT';
}

export function selectPrimaryIntent(
  extraction: IntentExtractionResult,
): string {
  const canon = extraction.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => isCanonicalIntent(item.intent))
    .sort(
      (left, right) =>
        right.item.confidence - left.item.confidence ||
        left.index - right.index,
    );
  return canon[0]?.item.intent ?? 'uncertain';
}

export function modeForIntent(intent: string): IntentMode {
  if (intent === 'safety_check') return 'SAFETY_CHECK';
  if (intent === 'request_care_plan') return 'PLAN';
  if (intent === 'ask_question') return 'ASK';
  if (
    intent === 'declare_farm_profile' ||
    intent === 'update_farm_profile' ||
    intent === 'update_production_unit' ||
    intent === 'onboarding_conversation' ||
    intent === 'update_household_profile'
  ) {
    return 'PROFILE';
  }
  if (isAllowedIntent(intent)) return 'LOG';
  return 'UNCERTAIN';
}

export function resolveExtractionMode(
  extraction: IntentExtractionResult,
  primaryIntent: string,
): IntentMode {
  if (isIntentMode(extraction.mode)) return extraction.mode;
  return modeForIntent(primaryIntent);
}

export function withTasksSummary(
  summary: string,
  tasks: Array<{ title: string; dueDate?: string; stage?: string }> = [],
): string {
  // Stage, then title: "Tưới nước" for ten days in a row is one line, not ten.
  const stages = new Map<string, Map<string, string[]>>();
  for (const task of tasks) {
    const stage = task.stage ?? 'Việc cần làm';
    const titles = stages.get(stage) ?? new Map<string, string[]>();
    const days = titles.get(task.title) ?? [];
    if (task.dueDate) days.push(task.dueDate);
    stages.set(stage, titles.set(task.title, days));
  }
  const lines = [...stages].map(
    ([stage, titles]) =>
      `• ${stage}: ${[...titles]
        .map(([title, days]) => `${daysLabel(days)}${title}`)
        .join('; ')}.`,
  );
  return [summary, ...lines].join('\n');
}

function daysLabel(days: string[]): string {
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return '';
  const short = (day: string) => displayDate(day).slice(0, 5);
  if (first === last) return `${short(first)} `;
  const every = Math.round(
    (Date.parse(last) - Date.parse(first)) / 86_400_000 / (days.length - 1),
  );
  return `${short(first)}–${short(last)} ${every > 1 ? `cứ ${every} ngày` : 'mỗi ngày'} `;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

export const MIXED_CHOICE_QUESTION =
  'Mình thấy bạn vừa có câu hỏi vừa muốn ghi nhận việc. Bạn muốn mình trả lời câu hỏi hay ghi nhận việc này trước?';

export function policyAnswer(
  text: string,
  answerKind: AssistantAnswerKind,
  source?: { citations: unknown[]; policyVersion: string },
): RoutedAnswer {
  return {
    core: {
      kind: 'ANSWER',
      policyVersion: source?.policyVersion ?? ASSISTANT_POLICY_VERSION,
      answer: { text, citations: source?.citations ?? [], answerKind },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-garden-check.v1',
    kbVersion: source ? `safety:${source.policyVersion}` : 'none',
  };
}

export function clarifyPicker(interpreted?: string): RoutedAnswer {
  const heard = interpreted
    ?.replace(/["\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return {
    core: {
      kind: 'CLARIFY',
      policyVersion: ASSISTANT_POLICY_VERSION,
      clarification: {
        question: heard
          ? `Mình nghe là "${heard}". Có phải bạn muốn hỏi thông tin hay ghi nhận việc chăm sóc cây trồng, vật nuôi không ạ?`
          : 'Bạn muốn hỏi thông tin hay ghi nhận việc chăm sóc cây trồng, vật nuôi?',
        options: [
          { value: 'ask_question', label: 'Hỏi thông tin' },
          { value: 'capture', label: 'Ghi nhận việc chăm sóc' },
        ],
      },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-clarify.v1',
    kbVersion: 'none',
  };
}

export function mixedChoicePicker(): RoutedAnswer {
  return {
    core: {
      kind: 'CLARIFY',
      policyVersion: ASSISTANT_POLICY_VERSION,
      clarification: {
        question: MIXED_CHOICE_QUESTION,
        options: [
          { value: 'ask_question', label: 'Trả lời câu hỏi' },
          { value: 'capture', label: 'Ghi nhận việc này' },
        ],
      },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-clarify.v1',
    kbVersion: 'none',
  };
}
