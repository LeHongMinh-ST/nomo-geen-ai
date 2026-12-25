import type { ExtractedIntent } from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { matchCareUnitByText } from '../../../../shared/text/unit-match.js';
import { toVietnamDateString } from '../../../../shared/time/vietnam-time.js';
import type {
  CaptureIntentCode,
  CaptureSessionContext,
} from '../../domain/capture.types.js';
import {
  type DraftChange,
  type DraftField,
  type DraftItem,
  draftItems,
} from '../../domain/draft-items.js';
import { isAllowedIntent } from '../../domain/draft-validator.js';
import type { ExistingHouseholdProfile } from '../../domain/household-planner.js';
import { guardPlannedCrops } from '../../domain/planned-crop-guard.js';
import type { CaptureUnitContext } from './capture-build-context.js';
import type { CaptureDraftBuilder } from './capture-draft-builder.js';
import {
  type DraftChangeReason,
  type DraftChangeResult,
  mainOf,
  readPastDay,
} from './capture-draft-changes.js';

/** What the model read in one sentence said while a draft is open. */
export interface PlannedTurn {
  /** The version the model was shown. */
  draftVersion: number;
  changes: DraftChange[];
  /** `rawQuote` is the part of the sentence about that piece of work. */
  newItems: ExtractedIntent[];
  /** Fields the user meant but whose words could not be trusted. */
  problems?: DraftChangeResult['problems'];
}

export interface PlannedTurnResult {
  drafts: CaptureDraftInput[];
  changed: boolean;
  problems: DraftChangeResult['problems'];
  /** Everything would be gone: ask before cancelling, change nothing. */
  emptied: boolean;
}

/** What a planned turn adds to the session it returns. */
export interface PlannedSession {
  planned: Pick<PlannedTurnResult, 'changed' | 'problems' | 'emptied'>;
}

export interface PlannedTurnContext {
  text: string;
  source: 'user_voice' | 'user_text';
  modality: 'TEXT' | 'VOICE' | 'CHIP';
  householdId: string;
  units: CaptureUnitContext[];
  sessionContext: CaptureSessionContext;
  existingHousehold: ExistingHouseholdProfile;
  askedSlot?: string;
  options: Array<{ value: string; label: string }>;
}

/** Drop, then set, then add; `current` is never touched. */
export async function applyPlannedTurn(
  builder: CaptureDraftBuilder,
  current: CaptureDraftInput[],
  planned: PlannedTurn,
  ctx: PlannedTurnContext,
): Promise<PlannedTurnResult> {
  const drafts = structuredClone(current);
  const result = await builder.applyChanges(drafts, planned.changes, ctx);
  const problems = [...result.problems];
  for (const problem of planned.problems ?? []) {
    if (!problems.some(({ field }) => field === problem.field)) {
      problems.push(problem);
    }
  }
  const items = draftItems(drafts);
  const replaced =
    result.dropped.length === 1 ? result.dropped[0]?.drafts : undefined;
  let changed = result.changed;
  // The household questions come first; other work waits, as it always has.
  const declaring = drafts.some(
    (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
  );
  const rest = withoutQuotes(ctx.text, planned.changes);
  for (const item of declaring ? [] : newWork(planned, ctx.text)) {
    const added = await addWork(builder, items, item, replaced, rest, ctx);
    if (added === 'ASK_ITEM') problems.push({ field: 'unit', reason: added });
    else changed = added || changed;
  }
  if (items.length === 0) {
    return { drafts: current, changed: false, problems: [], emptied: true };
  }
  return {
    drafts: items.flatMap((item) => item.drafts),
    changed,
    problems,
    emptied: false,
  };
}

const NUMBER =
  'một|mốt|hai|ba|bốn|tư|năm|sáu|bảy|bẩy|tám|chín|mười|mươi|lăm|linh|lẻ|chục|trăm|nghìn|ngàn|phẩy|\\d+';

/** Whole words only: "5" is not part of "15 kg", nor "hai ký" of "mười hai ký". */
function cutOut(text: string, said: string): string {
  const quote = said.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(
    new RegExp(
      `(?<![\\p{L}\\p{N}]|\\d[.,])(?<!(?<!\\p{L})(?:${NUMBER})\\s+)${quote}(?![\\p{L}\\p{N}]|[.,]\\d)`,
      'iu',
    ),
    ' ',
  );
}

function withoutQuotes(text: string, changes: DraftChange[]): string {
  return (
    changes
      // "Phun AbaGreen chứ có tưới đâu": dropped work took no words with it.
      .filter(({ action }) => action !== 'DROP')
      .reduce((rest, { said }) => (said ? cutOut(rest, said) : rest), text)
      .replace(/\s+/g, ' ')
      .replace(/^[\s,.;]+/, '')
      .trim()
  );
}

/** Each new piece of work with only the words that are about it. */
function newWork(planned: PlannedTurn, text: string): ExtractedIntent[] {
  const byQuote = new Map<string, ExtractedIntent[]>();
  for (const item of planned.newItems) {
    if (!isAllowedIntent(item.intent)) continue;
    const heard = item.rawQuote?.trim() || text;
    // "Phân đạm" already went into the open draft; it is not this work's too.
    const own = withoutQuotes(heard, planned.changes);
    if (!own) continue;
    byQuote.set(own, [...(byQuote.get(own) ?? []), item]);
  }
  return [...byQuote].flatMap(([own, items]) =>
    guardPlannedCrops(own, {
      mode: 'LOG',
      confidence: 1,
      items: items.map((item) => ({ ...item, rawQuote: own })),
      modelVersion: 'planned',
      promptVersion: 'planned',
    }).items.map((item) => ({ ...item, rawQuote: item.rawQuote ?? own })),
  );
}

const SAYS_WHEN =
  /(?<!\p{L})(?:thứ\s+(?:hai|ba|tư|năm|sáu|bảy|\d)|chủ nhật|ngày|hôm|tuần|tháng|bữa|sáng|trưa|chiều|tối|nãy|nay|vừa\s+(?:rồi|xong)|(?:tôi|mình|em|anh|chị|nhà)\s+(?:vừa|mới))(?!\p{L})|^(?:vừa|mới)(?!\p{L})|\d\s*[/-]\s*\d/u;
/** "Mới mua", "làm cỏ mới đúng" say nothing about the day; "thêm" is one more. */
const ONE_MORE = /(?<!\p{L})(?:thêm|nữa|khác|còn)(?!\p{L})/iu;

const saysWhen = (text: string) =>
  SAYS_WHEN.test(text.normalize('NFC').toLowerCase());

function spokenDay(at: string): string {
  const [year, month, day] = toVietnamDateString(new Date(at)).split('-');
  return `ngày ${day}/${month}/${year}`;
}

async function addWork(
  builder: CaptureDraftBuilder,
  items: DraftItem[],
  item: ExtractedIntent,
  replaced: CaptureDraftInput[] | undefined,
  rest: string,
  ctx: PlannedTurnContext,
): Promise<boolean | 'ASK_ITEM'> {
  const heard = item.rawQuote ?? '';
  // "Phân gà" is a fertilizer, not the flock.
  const place = heard.replace(/(?<!\p{L})phân\s+\p{L}+/giu, ' ');
  const named = matchCareUnitByText(ctx.units, heard)?.id ?? item.unitId;
  const elsewhere = !named && (await builder.speciesNamed(place)) !== null;
  const before = replaced ? mainOf(replaced)?.main : undefined;
  const unitId =
    named ??
    (!elsewhere && typeof before?.payload.unitId === 'string'
      ? before.payload.unitId
      : undefined);
  const { unitId: _unit, siteId: _site, ...withoutPlace } = ctx.sessionContext;
  const drafts = await builder.buildDrafts({
    text: heard,
    item: { ...item, ...(unitId ? { unitId } : {}) },
    intent: item.intent as CaptureIntentCode,
    source: ctx.source,
    confidence: item.confidence,
    // The bed on screen is not where work named elsewhere was done.
    sessionContext: elsewhere || unitId ? withoutPlace : ctx.sessionContext,
    householdId: ctx.householdId,
    modality: ctx.modality,
    units: ctx.units,
    existingHousehold: ctx.existingHousehold,
  });
  const built = mainOf(drafts);
  if (!built) return false;
  const oneMore = ONE_MORE.test(heard.normalize('NFC'));
  const product = built.main.payload.productText;
  const same = items.filter((other) => {
    const used = mainOf(other.drafts)?.main.payload.productText;
    // "Tôi bón cả phân đạm nữa" beside NPK is a second application.
    const another = oneMore && product && used && product !== used;
    return !another && sameWork(other.drafts, drafts);
  });
  const there = same.filter((other) => {
    const at = mainOf(other.drafts)?.main;
    return (at?.payload.unitId ?? at?.targetId) === unitId;
  });
  const unplaced = () =>
    same.filter((other) => {
      const at = mainOf(other.drafts)?.main;
      return !(at?.payload.unitId ?? at?.targetId);
    });
  // A flock or bed being declared has no unit yet, so its name proves nothing.
  const repeated = elsewhere
    ? oneMore
      ? []
      : built.kind === 'planting'
        ? same
        : unplaced()
    : unitId
      ? there.length > 0
        ? there
        : unplaced()
      : same;
  if (repeated.length > 1) return 'ASK_ITEM';
  const [again] = repeated;
  if (again) {
    // Told again, maybe with more in it: read into that work alone.
    return builder.applyClarificationReply(
      again.drafts,
      heard,
      ctx.source,
      ctx.units,
      [item],
      ctx.householdId,
      ctx.options,
      ctx.existingHousehold,
      ctx.askedSlot,
    );
  }
  if (['care', 'input', 'harvest'].includes(built.kind) && !saysWhen(heard)) {
    const day = before?.payload.occurredAt;
    // "Hôm qua tôi bón NPK, tưới nữa": the day may stand outside this quote.
    const spoken = saysWhen(rest) ? readPastDay(rest) : null;
    const said =
      spoken && typeof spoken !== 'string'
        ? rest
        : typeof day === 'string'
          ? spokenDay(day)
          : null;
    if (said) {
      await builder.applyChanges(
        drafts,
        [{ field: 'date', action: 'SET', said }],
        { ...ctx, text: said, askedSlot: undefined, options: [] },
      );
    }
  }
  items.push(...draftItems(drafts));
  return true;
}

function sameWork(
  left: CaptureDraftInput[],
  right: CaptureDraftInput[],
): boolean {
  const [one, other] = [mainOf(left), mainOf(right)];
  if (!one || !other || one.kind !== other.kind) return false;
  if (one.main.payload.eventType !== other.main.payload.eventType) return false;
  if (one.kind !== 'planting') return true;
  const species = [one, other].map(({ main }) => main.payload.speciesId);
  return !species[0] || !species[1] || species[0] === species[1];
}

const FIELD_NAME: Record<DraftField, string> = {
  unit: 'nơi trồng, nuôi',
  activity: 'việc đã làm',
  date: 'ngày',
  product: 'tên phân hay thuốc',
  quantity: 'lượng',
  area: 'diện tích',
  count: 'số lượng cây, con',
  species: 'tên cây hay con',
  outputType: 'loại nông sản',
  quality: 'chất lượng',
  location: 'tỉnh và xã',
  soil: 'loại đất',
  pastInput: 'phân, thuốc đã dùng',
  purpose: 'mục đích',
  name: 'tên',
  goals: 'mục tiêu',
  sensitiveGroups: 'nhóm cần chú ý',
  choice: 'lựa chọn',
};

const ORDER: DraftChangeReason[] = [
  'ASK_ITEM',
  'NOT_DONE_YET',
  'UNREADABLE',
  'UNSUPPORTED_FIELD',
];

/** The one thing to ask about first, and how to say it. */
export function problemPrompt(problems: DraftChangeResult['problems']): {
  field: DraftField;
  reason: DraftChangeReason;
  text: string;
} | null {
  const [first] = [...problems].sort(
    (left, right) => ORDER.indexOf(left.reason) - ORDER.indexOf(right.reason),
  );
  if (!first) return null;
  const names = problems
    .filter(({ reason }) => reason === first.reason)
    .map(({ field }) => FIELD_NAME[field]);
  const text = {
    ASK_ITEM: 'Bạn muốn sửa việc nào?',
    NOT_DONE_YET:
      'Việc này chưa làm nên mình chưa ghi. Bạn làm việc này ngày nào?',
    UNREADABLE: `Mình chưa nghe rõ ${names.join(' và ')}.`,
    UNSUPPORTED_FIELD:
      "Mình chưa đổi được mục này bằng lời. Bạn nói 'hủy' rồi kể lại giúp mình nhé.",
  }[first.reason];
  return { ...first, text };
}

export const ASK_CANCEL = "Bạn muốn hủy bản nháp này không? Nói 'hủy' để bỏ.";
