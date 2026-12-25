import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import {
  parseHarvestAmount,
  parseHarvestPurpose,
  parseHarvestQuality,
  saidHarvestFinished,
  word,
} from '../../../../shared/text/harvest-text.js';
import { inferOutputTypeFromText } from '../../../../shared/text/output-type.util.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../../shared/text/unit-match.js';
import { normalizeHarvest } from '../../../farm-records/domain/harvest.js';
import { refreshMissingRequired } from '../../domain/capture-flow.js';
import { BARE_NUMBER } from '../../domain/planting-scale.js';
import type {
  BuildContext,
  CaptureUnitContext,
} from './capture-build-context.js';
import {
  parseAppliedAtFromText,
  pastDateFromText,
  setProfileDraftField,
} from './capture-support.js';

type Source = FieldProvenance['source'];

/** The plant or animal a question is about; empty while it is not known. */
export interface AskedAbout {
  domain?: string;
  speciesLabel?: string;
  outputType?: string;
  eventType?: string;
}

/**
 * How each kind of crop is counted; the first match wins, so "rau khoai lang"
 * is a leaf and "bí ngô" is a fruit.
 * ponytail: matched by name, and a crop not listed is asked in kg. Move it to
 * the species catalog once the catalog holds more than a handful of crops.
 */
const CROP_UNITS: Array<[RegExp, string]> = [
  [word('rau củ|hoa lơ|súp lơ|bông cải'), 'kg'],
  [word('hoa'), 'số bông hay số bó'],
  [
    word(
      'rau|ngọn|lá|xà lách|mồng tơi|hành (?:lá|hoa)|hẹ|thì là|ngò|húng|tía tô|kinh giới|cần tây|măng tây|sả|đậu (?:đũa|cô ve)|(?<!(?:bắp|củ) )cải(?! (?:bắp|củ|thảo))',
    ),
    'kg hay số bó',
  ],
  [word('củ|khoai|sắn|cà rốt|su hào|hành|tỏi|gừng|nghệ|riềng'), 'kg hay số củ'],
  [word('chuối'), 'kg, số nải hay số buồng'],
  [
    word(
      'bí|bầu|mướp|dưa|cà(?! phê)|ớt|su su|đậu bắp|chanh|cam|quýt|bưởi|xoài|ổi|mít|dừa|na|táo|lê|đu đủ|dứa|thơm|khóm|thanh long|hồng|bơ|sầu riêng|măng cụt|roi|mận|đào|khế|vú sữa',
    ),
    'kg hay số quả',
  ],
  [word('ngô|bắp'), 'kg hay số bắp'],
  [
    word('lúa|thóc|mía|cà phê|tiêu|điều|cao su|chè|lạc|đậu|đỗ|vừng|vải|nhãn'),
    'kg, tạ hay tấn',
  ],
];

function howToSay(units: string): string {
  return units === 'kg'
    ? 'Nói theo kg là được.'
    : `Nói theo ${units} đều được.`;
}

/** Words for this harvest: rau is weighed, gà is counted, sữa is measured. */
export function harvestWords(about: AskedAbout): {
  product: string;
  question: string;
  notYet: string;
  /** What a bare number means; only when there is no doubt. */
  bareUnit?: string;
} {
  const label = about.speciesLabel?.trim() ?? '';
  const name = label.charAt(0).toLowerCase() + label.slice(1);
  if (about.domain === 'LIVESTOCK') {
    // "Gà đẻ" sold for meat says so, and then the output type is known.
    const type =
      about.outputType ??
      (/đẻ(?!\p{L})/u.test(name)
        ? 'EGG'
        : /(?<!\p{L})(?:bò|dê|trâu)\s.*sữa/u.test(name)
          ? 'MILK'
          : undefined);
    if (type === 'EGG') {
      return {
        product: 'trứng',
        question: 'Bạn nhặt được bao nhiêu quả trứng?',
        notYet: 'Chưa đếm',
        bareUnit: 'quả trứng',
      };
    }
    if (type === 'MILK') {
      return {
        product: 'sữa',
        question: 'Bạn vắt được bao nhiêu lít sữa?',
        notYet: 'Chưa đong',
        bareUnit: 'lít',
      };
    }
    if (word('ong|yến|tằm|trùn|giun|dế|ruồi').test(name)) {
      const bees = word('ong').test(name);
      const product = bees
        ? 'mật ong'
        : word('yến').test(name)
          ? 'tổ yến'
          : word('tằm').test(name)
            ? 'kén tằm'
            : name;
      return {
        product,
        question: `Bạn thu được bao nhiêu ${product}? ${howToSay(bees ? 'kg hay lít' : 'kg')}`,
        notYet: 'Chưa cân',
      };
    }
    return {
      product: name,
      question: `Bạn xuất chuồng bao nhiêu con${name ? ` ${name}` : ''}? Nói số con hay số kg đều được.`,
      notYet: 'Chưa đếm',
      bareUnit: 'con',
    };
  }
  const units =
    about.domain === 'AQUA'
      ? word('tôm|thẻ|tép|ngao|nghêu|sò|hàu|hến|ốc|rong').test(name)
        ? 'kg hay tạ'
        : 'kg hay số con'
      : name
        ? (CROP_UNITS.find(([crop]) => crop.test(name))?.[1] ?? 'kg')
        : 'kg, số bó hay số quả';
  return {
    product: name,
    question: `Bạn thu được bao nhiêu${name ? ` ${name}` : ''}? ${howToSay(units)}`,
    notYet: units.startsWith('kg') ? 'Chưa cân' : 'Chưa đếm',
  };
}

/** "20" after "bao nhiêu con gà?" is 20 con; "30 quả" from a hen is eggs. */
export function withAnimalUnit(text: string, about: AskedAbout): string {
  if (about.domain !== 'LIVESTOCK') return text;
  const { bareUnit } = harvestWords(about);
  const said = text.trim().replace(/[.!,;]+$/, '');
  return bareUnit && BARE_NUMBER.test(normalizeText(said))
    ? `${said.replace(/\s+(?:thôi|ạ|nhé|nha)$/iu, '')} ${bareUnit}`
    : text.replace(/(?<!\p{L})quả(?!\p{L}|\s+trứng)/iu, 'quả trứng');
}

export function isHarvestDraft(draft: CaptureDraftInput): boolean {
  return draft.payload.intent === 'record_harvest';
}

export function buildHarvestDraft(ctx: BuildContext): CaptureDraftInput[] {
  const said = ctx.item.rawQuote?.trim() || ctx.text;
  const active = ctx.units.filter((unit) => unit.status === 'ACTIVE');
  const explicitUnitId =
    typeof ctx.item.unitId === 'string' && ctx.item.unitId.trim()
      ? ctx.item.unitId.trim()
      : undefined;
  const unit =
    (explicitUnitId
      ? ctx.units.find((item) => item.id === explicitUnitId)
      : undefined) ??
    ctx.units.find((item) => item.id === ctx.sessionContext.unitId) ??
    // The words about this harvest first: "5 kg cải và 3 kg ớt" is two of them.
    matchCareUnitByText(active, said) ??
    matchCareUnitByText(active, ctx.text) ??
    matchCareUnitByText(ctx.units, said);
  const now = new Date();
  const applied = parseAppliedAtFromText(said, now);
  const pastDay = applied ? null : pastDateFromText(said, now);
  const occurredAt = applied
    ? applied.at
    : pastDay
      ? new Date(`${pastDay}T00:00:00+07:00`)
      : now;
  const timePrecision = applied?.timePrecision ?? (pastDay ? 'DAY' : 'EXACT');
  const draft: CaptureDraftInput = {
    operation: 'CREATE',
    entityType: 'EVENT_LOG',
    payload: {
      intent: 'record_harvest',
      eventType: 'harvest',
      occurredAt: occurredAt.toISOString(),
      timePrecision,
      note: said,
    },
    fieldProvenance: [
      {
        path: 'eventType',
        value: 'harvest',
        source: ctx.source,
        status: 'confirmed',
        confidence: ctx.confidence,
      },
      {
        path: 'occurredAt',
        value: occurredAt.toISOString(),
        source: applied || pastDay ? ctx.source : 'default',
        status: applied || pastDay ? 'confirmed' : 'auto',
      },
      { path: 'note', value: said, source: ctx.source, status: 'auto' },
    ],
    missingRequired: [],
    missingRecommended: [],
    warnings: [],
    status: 'DRAFT',
  };
  if (unit) setHarvestUnit(draft, unit, ctx.source);
  readHarvestFacts(draft, said, ctx.source);
  refreshMissingRequired([draft]);
  return [draft];
}

export function setHarvestUnit(
  draft: CaptureDraftInput,
  unit: CaptureUnitContext,
  source: Source,
): void {
  setProfileDraftField(draft, 'unitId', unit.id, source, 'confirmed', {});
  draft.payload.siteId = unit.siteId;
  const outputType = inferOutputTypeFromText(
    String(draft.payload.note ?? ''),
    unit.domain,
  );
  if (outputType) draft.payload.outputType = outputType;
  else delete draft.payload.outputType;
}

/** Fills only what the words say; returns whether anything was learned. */
function readHarvestFacts(
  draft: CaptureDraftInput,
  text: string,
  source: Source,
): boolean {
  const amount = parseHarvestAmount(text);
  const quality = parseHarvestQuality(text);
  const purpose = parseHarvestPurpose(text);
  const set = (path: string, value: unknown, approx = false) =>
    setProfileDraftField(
      draft,
      path,
      value,
      source,
      approx ? 'approx' : 'confirmed',
      { confidence: 1, rawValue: text },
    );
  if (amount) {
    set('quantity', amount.value, amount.approx);
    draft.payload.quantityUnit = amount.unit;
    if (amount.approx) draft.payload.quantityApprox = true;
    else delete draft.payload.quantityApprox;
    delete draft.payload.quantityUnknown;
  }
  if (quality) {
    set('quality', quality);
    delete draft.payload.qualityUnknown;
  }
  if (purpose) set('purpose', purpose);
  if (saidHarvestFinished(text)) set('finished', true);
  return Boolean(amount || quality || purpose);
}

const SKIP =
  /^(?:(?:minh|toi)\s+)?(?:bo qua|de sau|khong ro|khong biet|chua ro|chua can|chua dem|chua dong|khong can|khong nho|skip|unknown)\b/;
export const QUALITY_VALUES = [
  'poor',
  'temporary',
  'fair',
  'good',
  'excellent',
];

/**
 * Answers to the harvest questions. "Chưa cân" is a valid answer: the harvest
 * is still a fact, it is just stored without an amount.
 */
export function applyHarvestReply(
  drafts: CaptureDraftInput[],
  text: string,
  source: Source,
  units: CaptureUnitContext[],
): boolean {
  const draft = drafts.find(
    (item) => isHarvestDraft(item) && item.missingRequired.length > 0,
  );
  if (!draft) return false;
  const asked = draft.missingRequired[0];
  if (asked === 'target') {
    const unit =
      units.find((item) => item.id === text.trim()) ??
      matchCareUnitByText(units, text);
    if (!unit) return false;
    setHarvestUnit(draft, unit, source);
    return true;
  }
  if (asked === 'harvestQuality' && QUALITY_VALUES.includes(text.trim())) {
    setProfileDraftField(
      draft,
      'quality',
      text.trim(),
      source,
      'confirmed',
      {},
    );
    return true;
  }
  // "Chưa cân được, chất lượng khá" skips the amount but does tell the quality.
  const unit = units.find((item) => item.id === draft.payload.unitId);
  const said =
    asked === 'harvestQuantity' && unit
      ? withAnimalUnit(text, {
          domain: unit.domain,
          speciesLabel: unit.speciesLabel,
          ...(typeof draft.payload.outputType === 'string'
            ? { outputType: draft.payload.outputType }
            : {}),
        })
      : text;
  const learned = readHarvestFacts(draft, said, source);
  const field = asked === 'harvestQuantity' ? 'quantity' : 'quality';
  if (
    draft.payload[field] === undefined &&
    (asked === 'harvestQuantity' || asked === 'harvestQuality') &&
    SKIP.test(normalizeText(text))
  ) {
    draft.payload[
      asked === 'harvestQuantity' ? 'quantityUnknown' : 'qualityUnknown'
    ] = true;
    return true;
  }
  return learned;
}

/** What the journal keeps; read from the final card, never from old wording. */
export function harvestEventBody(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...normalizeHarvest(payload),
    ...(typeof payload.note === 'string' ? { note: payload.note } : {}),
  };
}
