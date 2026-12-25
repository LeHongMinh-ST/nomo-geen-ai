import type { CaptureDraftInput } from '../../../shared/context/capture-draft.js';
import { HOUSEHOLD_PROFILE_QUESTION_TEMPLATES } from '../../../shared/household/household-profile.js';
import {
  careTaskTypesFromText,
  detectEditIntent,
} from '../../../shared/text/edit-command.js';
import { word } from '../../../shared/text/harvest-text.js';
import {
  parseAreaFromText,
  parseCountFromText,
} from '../../../shared/text/slot-extraction.js';
import {
  hasQuestionCue,
  normalizeText,
  VI_NUMBER_TOKEN_SOURCE,
} from '../../../shared/text/text.util.js';
import { hasDeferredSlot, markSlotDeferred } from './household-planner.js';

/** The slot asked while the size of a new planting or herd is unknown. */
export const PLANTING_SCALE_SLOT = 'productionScale';
/** Unclear answers must not turn into an endless loop. */
const MAX_QUESTIONS = 3;

interface Planting {
  site?: CaptureDraftInput;
  unit: CaptureDraftInput;
  missing: Array<'stockCount' | 'areaM2'>;
}

/**
 * Places and herds being declared. Planned crops have their own checklist, and
 * onboarding its own question budget.
 */
function openPlantings(
  drafts: CaptureDraftInput[],
  includePlanned = false,
): Planting[] {
  if (drafts.some((draft) => draft.entityType === 'HOUSEHOLD_PROFILE')) {
    return [];
  }
  return drafts
    .filter(
      ({ entityType, operation, payload }) =>
        entityType === 'PRODUCTION_UNIT' &&
        operation === 'CREATE' &&
        payload.intent === 'create_crop_planting' &&
        (includePlanned || payload.planned !== true),
    )
    .map((unit) => {
      const site = drafts.find(
        (draft) =>
          draft.entityType === 'SITE' &&
          draft.payload.localRef === unit.payload.siteRef,
      );
      const missing: Planting['missing'] = [];
      const own = site ? [site, unit] : [unit];
      if (hasDeferredSlot(own, PLANTING_SCALE_SLOT)) {
        return { ...(site ? { site } : {}), unit, missing };
      }
      if (
        unit.payload.domain !== 'CROP' &&
        unit.payload.stockCount === undefined
      ) {
        missing.push('stockCount');
      }
      if (
        site &&
        site.payload.areaM2 === undefined &&
        site.payload.reuseSiteId === undefined &&
        // Nobody measures a pot in square metres.
        site.payload.siteType !== 'CHAU'
      ) {
        missing.push('areaM2');
      }
      return { ...(site ? { site } : {}), unit, missing };
    });
}

/** The planting a size belongs to: the one named, else the one being asked. */
function plantingFor(
  drafts: CaptureDraftInput[],
  text = '',
  includePlanned = false,
): Planting | undefined {
  const plantings = openPlantings(drafts, includePlanned);
  const said = ` ${normalizeText(text)} `;
  const named = plantings.filter(({ unit }) => {
    const label = normalizeText(String(unit.payload.speciesLabel ?? ''));
    return label && said.includes(` ${label} `);
  });
  if (named.length === 1) return named[0];
  return (
    plantings.find(({ missing }) => missing.length > 0) ??
    (plantings.length === 1 ? plantings[0] : undefined)
  );
}

/** Bees are counted in colonies, other animals one by one. */
export function countedAnimal(name: string): string {
  return `${word('ong').test(name) ? 'đàn' : 'con'} ${name}`;
}

/** The next question about size, or null when there is nothing left to ask. */
export function plantingScaleQuestion(
  drafts: CaptureDraftInput[],
  askedBefore: number,
): {
  question: string;
  options: Array<{ value: string; label: string }>;
} | null {
  if (askedBefore >= MAX_QUESTIONS) return null;
  const planting = plantingFor(drafts);
  if (!planting || planting.missing.length === 0) return null;
  const { site, unit, missing } = planting;
  const count = `Bạn nuôi bao nhiêu ${countedAnimal(String(unit.payload.speciesLabel ?? '').toLowerCase())}`;
  const area = `${String(site?.payload.name ?? '')} rộng khoảng bao nhiêu mét vuông`;
  if (!missing.includes('areaM2'))
    return { question: `${count}?`, options: [] };
  if (missing.includes('stockCount')) {
    return { question: `${count}, và ${area}?`, options: [] };
  }
  return {
    question: `${area}?`,
    options: HOUSEHOLD_PROFILE_QUESTION_TEMPLATES.productionScale.chips.map(
      ({ value, label }) => ({ value, label }),
    ),
  };
}

/** "Để sau" settles the size of everything being declared at once. */
export function deferPlantingScale(
  drafts: CaptureDraftInput[],
  rawText: string,
): boolean {
  let changed = false;
  for (const { site, unit, missing } of openPlantings(drafts)) {
    for (const field of missing) {
      const draft = field === 'areaM2' ? site : unit;
      if (draft && markSlotDeferred([draft], PLANTING_SCALE_SLOT, rawText)) {
        changed = true;
      }
    }
  }
  return changed;
}

const FILLER =
  /\b(?:da|vang|a|u|toi|minh|em|nha|co|la|thi|va|voi|con|nuoi|trong|tha|dien tich|so luong|quy mo|dan|chuong|ao|luong|ruong|vuon|gian|cho nay|cho do|no|do|nay|rong|khoang|chung|tam|uoc|gan|hon|tat ca|tong cong|tong|duoc|thoi|nhe|chac)\b/g;
/** "Gà chết 3 con" is news about the herd, not its size. */
const OTHER_NEWS = /\b(?:chet|om|benh|da ban|vua ban)\b/;
export const BARE_NUMBER = new RegExp(
  `^(?:(?:da|vang|khoang|chung|tam|co|chac|la|do) )*${VI_NUMBER_TOKEN_SOURCE}(?: (?:thoi|a|nhe|nha))*$`,
);

/** "Khoảng 20" or "20 mét", right after being asked for an area. */
export function withAreaUnit(text: string): string {
  const number = text
    .trim()
    .replace(/[.!,;]+$/, '')
    .replace(/\s*(?:mét|met|m)$/iu, '');
  return BARE_NUMBER.test(normalizeText(number)) ? `${number} mét vuông` : text;
}

/**
 * The size a sentence gives for the planting being declared, and the drafts it
 * belongs to. Null when the sentence is about anything else: "cho 30 con gà ăn"
 * is work done, not the size of the herd.
 */
export function plantingScaleReply(
  drafts: CaptureDraftInput[],
  text: string,
  asked: boolean,
): { drafts: CaptureDraftInput[]; text: string } | null {
  // A garden being declared keeps "30 m²" for itself; a planned bed takes it.
  const planting = plantingFor(
    drafts,
    text,
    !drafts.some(({ entityType }) => entityType === 'FARM_PROFILE'),
  );
  if (!planting || hasQuestionCue(text)) return null;
  const { site, unit, missing } = planting;
  let said = text.trim().replace(/[.!,;]+$/, '');
  if (asked && missing.length === 1) {
    if (missing[0] === 'areaM2') said = withAreaUnit(said);
    else if (BARE_NUMBER.test(normalizeText(said))) said = `${said} con`;
  }
  const area = parseAreaFromText(said);
  const count = parseCountFromText(said);
  if (!area && !count) return null;
  if (count && unit.payload.domain === 'CROP') return null;
  const reply = { drafts: site ? [site, unit] : [unit], text: said };
  if (asked) {
    return careTaskTypesFromText(said).length === 0 &&
      !detectEditIntent(said) &&
      !OTHER_NEWS.test(normalizeText(said))
      ? reply
      : null;
  }
  const rest = [
    area?.quote,
    count?.quote,
    String(site?.payload.name ?? ''),
    String(unit.payload.speciesLabel ?? ''),
  ]
    .map((part) => normalizeText(part ?? ''))
    .filter(Boolean)
    .reduce((left, part) => left.replace(part, ' '), normalizeText(said))
    .replace(FILLER, ' ')
    .replace(/[^a-z0-9]+/g, '');
  return rest ? null : reply;
}
