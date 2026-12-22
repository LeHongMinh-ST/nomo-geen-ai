import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { isPrescriptionRequest } from '../../../shared/safety/safety-text.js';
import {
  hasQuestionCue,
  normalizeText,
} from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import type { SessionContext } from '../domain/follow-up.js';

/** A question answered from the household's own records, not from articles. */
export type GardenCheckKind = 'HARVEST' | 'STANDARDS' | 'PRODUCT';

export interface GardenCheckState {
  kind: GardenCheckKind;
  question: string;
  unitId?: string;
  product?: string;
  /** What the last reply asked for. */
  awaiting?: 'UNIT' | 'PRODUCT';
}

const STANDARDS = /\bviet ?gap\b/;
const STANDARDS_GENERAL =
  /\b(?:la gi|gom|nhung gi|the nao|lam sao|dang ky|o dau|bao nhieu tien)\b/;
const PRODUCT = /\b(?:phan|thuoc|che pham|san pham)\b/;
const SUITABLE =
  /\b(?:co (?:hop|phu hop|dung duoc|bon duoc)|phu hop (?:khong|chu|chua)|hop khong|dung duoc khong|bon duoc khong)\b/;
const PLANT_HOW =
  /\b(?:bat dau|muon|dinh|du dinh|chuan bi|sap)\s+(?:bat dau\s+)?(?:trong|gieo)\b/;
const HOW = /\b(?:lam (?:the nao|sao|gi)|the nao|ra sao|bat dau tu dau)\b/;

export function gardenCheckKind(text: string): GardenCheckKind | null {
  const normalized = normalizeText(text);
  if (STANDARDS.test(normalized)) {
    return hasQuestionCue(text) && !STANDARDS_GENERAL.test(normalized)
      ? 'STANDARDS'
      : null;
  }
  return PRODUCT.test(normalized) && SUITABLE.test(normalized)
    ? 'PRODUCT'
    : null;
}

/** "Tôi muốn bắt đầu trồng rau cải, nên làm thế nào?" */
export function asksHowToPlant(text: string): boolean {
  const normalized = normalizeText(text);
  return PLANT_HOW.test(normalized) && HOW.test(normalized);
}

/** Words that end a product name, or stand where a name would be. */
const NAME_ENDS = new Set(
  (
    'nay do kia ay gi nao loai cho co dung cua toi minh vua dang khong de thi ' +
    'vao tren bon phun phu hop duoc roi hom ngay lieu bao may pha cach'
  ).split(' '),
);

/** "phân NPK" in the question, or undefined for "loại phân này". */
export function productNamedIn(text: string): string | undefined {
  const match =
    /(?<!\p{L})(phân bón|phân|thuốc|chế phẩm|sản phẩm)\s+((?:[^.,;?!]|[.,](?=\d))+)/iu.exec(
      text.normalize('NFC'),
    );
  const words = (match?.[2] ?? '').trim().split(/\s+/);
  const end = words.findIndex((word) => NAME_ENDS.has(normalizeText(word)));
  const name = (end < 0 ? words : words.slice(0, end)).slice(0, 5).join(' ');
  return match && name ? `${match[1]} ${name}` : undefined;
}

/**
 * "Tôi dùng thuốc AbaGreen có phù hợp không?" checks one named product; asking
 * for a dose or for which product to use is still a prescription.
 */
export function asksForPrescription(text: string): boolean {
  if (!isPrescriptionRequest(text)) return false;
  if (gardenCheckKind(text) !== 'PRODUCT') return true;
  const product = productNamedIn(text);
  return (
    !product ||
    isPrescriptionRequest(text.normalize('NFC').replace(product, ' '))
  );
}

type Unit = ContextSnapshot['units'][number];

export function unitLabel(snapshot: ContextSnapshot, unit: Unit): string {
  const site = snapshot.sites.find((item) => item.id === unit.siteId);
  return site ? `${unit.speciesLabel} - ${site.name}` : unit.speciesLabel;
}

function unitNamedIn(
  snapshot: ContextSnapshot,
  text: string,
): Unit | undefined {
  const units = snapshot.units
    .filter((unit) => unit.status === 'ACTIVE')
    .map((unit) => ({
      unit,
      speciesLabel: unit.speciesLabel,
      site: {
        name:
          snapshot.sites.find((site) => site.id === unit.siteId)?.name ?? '',
      },
    }));
  return matchCareUnitByText(units, text)?.unit;
}

/** The crop or animal a question is about: named, on screen, or the only one. */
export function unitAskedAbout(
  snapshot: ContextSnapshot,
  text: string,
  screenUnitId?: string,
): { unit?: Unit; choices: Array<{ value: string; label: string }> } {
  const active = snapshot.units.filter((unit) => unit.status === 'ACTIVE');
  const unit =
    unitNamedIn(snapshot, text) ??
    active.find((item) => item.id === screenUnitId) ??
    (active.length === 1 ? active[0] : undefined);
  return {
    ...(unit ? { unit } : {}),
    choices: unit
      ? []
      : active.slice(0, 5).map((item) => ({
          value: `unit:${item.id}`,
          label: unitLabel(snapshot, item),
        })),
  };
}

export function lastGardenCheck(
  session: SessionContext,
): GardenCheckState | null {
  const last = session.messages.at(-1);
  if (last?.role !== 'ASSISTANT') return null;
  const metadata = last.metadata as { gardenCheck?: GardenCheckState } | null;
  return metadata?.gardenCheck ?? null;
}

/** Continues the check when the message answers what was just asked. */
export function resumeGardenCheck(
  session: SessionContext,
  snapshot: ContextSnapshot,
  text: string,
  choice?: string,
): GardenCheckState | null {
  const state = lastGardenCheck(session);
  if (!state?.awaiting) return null;
  const { awaiting, ...check } = state;
  if (awaiting === 'UNIT') {
    const chosen = snapshot.units.find((unit) => choice === `unit:${unit.id}`);
    const unit =
      chosen ??
      (hasQuestionCue(text) ? undefined : unitNamedIn(snapshot, text));
    return unit ? { ...check, unitId: unit.id } : null;
  }
  return hasQuestionCue(text) || text.trim().split(/\s+/).length > 10
    ? null
    : { ...check, product: text.trim() };
}
