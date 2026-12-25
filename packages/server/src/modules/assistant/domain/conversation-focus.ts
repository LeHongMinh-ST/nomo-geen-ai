import type { ContextUnit } from '../../../shared/context/context-snapshot.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../shared/text/unit-match.js';
import type { SessionMessage } from './follow-up.js';

export interface ConversationFocus {
  unitId: string;
  at: string;
}

export interface FocusUnit extends ContextUnit {
  /** "Cải ngọt - Luống 1", when the caller has the site name. */
  label?: string;
  siteName?: string;
  site?: { name: string };
}

export interface ResolvedUnit {
  id: string;
  label: string;
  source: 'TEXT' | 'CONTEXT';
}

const FOCUS_MAX_TURNS = 6;
const FOCUS_MAX_AGE_MS = 30 * 60 * 1000;
const REMAINING_CUE =
  /(?<!\p{L})(?:kia|còn lại|con lai|luống kia|luong kia)(?!\p{L})/iu;

function unitLabel(unit: FocusUnit): string {
  if (unit.label?.trim()) return unit.label.trim();
  const site = unit.siteName ?? unit.site?.name ?? '';
  return site ? `${unit.speciesLabel} - ${site}` : unit.speciesLabel;
}

function asMatchable(unit: FocusUnit) {
  return {
    ...unit,
    speciesLabel: unit.speciesLabel,
    site: { name: unit.siteName ?? unit.site?.name ?? '' },
  };
}

function matchOne(unit: FocusUnit, text: string): boolean {
  return matchCareUnitByText([asMatchable(unit)], text) !== null;
}

function matchesText(units: FocusUnit[], text: string): FocusUnit[] {
  return units.filter((unit) => matchOne(unit, text));
}

function findFocusUnit(
  units: FocusUnit[],
  focus: ConversationFocus | null,
): FocusUnit | undefined {
  if (!focus) return undefined;
  return units.find((unit) => unit.id === focus.unitId);
}

/** Reads the server-written focus from the latest assistant turn, if still fresh. */
export function readFocus(
  messages: SessionMessage[],
  now: Date = new Date(),
): ConversationFocus | null {
  let index = -1;
  let focus: ConversationFocus | null = null;
  for (let at = messages.length - 1; at >= 0; at -= 1) {
    const message = messages[at];
    if (message?.role !== 'ASSISTANT') continue;
    const metadata = message.metadata as { focus?: unknown } | null | undefined;
    const raw = metadata?.focus as Partial<ConversationFocus> | undefined;
    if (
      typeof raw?.unitId === 'string' &&
      typeof raw?.at === 'string' &&
      !Number.isNaN(Date.parse(raw.at))
    ) {
      index = at;
      focus = { unitId: raw.unitId, at: raw.at };
      break;
    }
  }
  if (!focus || index < 0) return null;
  const age = now.getTime() - Date.parse(focus.at);
  if (age < 0 || age > FOCUS_MAX_AGE_MS) return null;
  const turnsAfter = messages.length - 1 - index;
  if (turnsAfter >= FOCUS_MAX_TURNS) return null;
  return focus;
}

/**
 * Decides which single production unit the sentence is about. Stops at the
 * first matching rule; null means ask again rather than guess.
 */
export function resolveUnit(input: {
  understood: string;
  proposed: string | null;
  units: FocusUnit[];
  focus: ConversationFocus | null;
  recentText: string;
}): ResolvedUnit | null {
  const units = input.units.filter((unit) => unit.status === 'ACTIVE');
  if (units.length === 0) return null;

  const textMatches = matchesText(units, input.understood);
  if (textMatches.length === 1) {
    const unit = textMatches[0] as FocusUnit;
    return { id: unit.id, label: unitLabel(unit), source: 'TEXT' };
  }
  if (textMatches.length > 1) {
    // Both beds were said out loud and each call names one of them. Two beds of
    // the same crop still need asking.
    const named = matchesText(textMatches, input.proposed ?? '');
    const [unit] = named;
    return named.length === 1 &&
      unit &&
      textMatches.every(
        (other) =>
          other.id === unit.id ||
          normalizeText(other.speciesLabel) !==
            normalizeText(unit.speciesLabel),
      )
      ? { id: unit.id, label: unitLabel(unit), source: 'TEXT' }
      : null;
  }

  const focusUnit = findFocusUnit(units, input.focus);
  if (
    REMAINING_CUE.test(input.understood.normalize('NFC')) &&
    units.length === 2 &&
    focusUnit
  ) {
    const other = units.find((unit) => unit.id !== focusUnit.id);
    if (other) {
      return { id: other.id, label: unitLabel(other), source: 'CONTEXT' };
    }
  }

  const proposed = input.proposed?.trim();
  if (proposed) {
    const named = matchesText(units, proposed);
    const candidate =
      named.length === 1
        ? named[0]
        : units.find(
            (unit) =>
              normalizeText(unitLabel(unit)) === normalizeText(proposed),
          );
    if (candidate) {
      const isFocus = focusUnit?.id === candidate.id;
      const inRecent = matchOne(candidate, input.recentText);
      if (isFocus || inRecent) {
        return {
          id: candidate.id,
          label: unitLabel(candidate),
          source: 'CONTEXT',
        };
      }
    }
  }

  if (units.length === 1) {
    const unit = units[0] as FocusUnit;
    return { id: unit.id, label: unitLabel(unit), source: 'CONTEXT' };
  }
  return null;
}

/** Label shown when the server asks which unit the user meant. */
export function focusUnitChoices(units: FocusUnit[]): Array<{
  value: string;
  label: string;
}> {
  return units
    .filter((unit) => unit.status === 'ACTIVE')
    .slice(0, 5)
    .map((unit) => ({ value: `unit:${unit.id}`, label: unitLabel(unit) }));
}
