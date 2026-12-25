import type {
  CaptureDraftInput,
  FieldProvenance,
} from '../../../../shared/context/capture-draft.js';
import {
  isHouseholdGoal,
  isSensitiveGroup,
} from '../../../../shared/household/household-profile.js';
import {
  careTaskTypesFromText,
  parseVietnameseDate,
  parseVietnameseTime,
} from '../../../../shared/text/edit-command.js';
import {
  parseHarvestAmount,
  parseHarvestQuality,
} from '../../../../shared/text/harvest-text.js';
import {
  actionForItem,
  hasAction,
  namesFutureDay,
} from '../../../../shared/text/not-done.js';
import { inferOutputTypeFromText } from '../../../../shared/text/output-type.util.js';
import {
  extractHouseholdSlots,
  parseAreaFromText,
  parseCountFromText,
  parsePlantCountFromText,
  saidApprox,
} from '../../../../shared/text/slot-extraction.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import { matchCareUnitByText } from '../../../../shared/text/unit-match.js';
import { toVietnamDateString } from '../../../../shared/time/vietnam-time.js';
import type { SpeciesCandidate } from '../../../knowledge/application/reference-catalog.service.js';
import { parseSingleAppliedAt } from '../../../safety-decision/domain/safety-time.js';
import { CARE_EVENT_TYPES } from '../../domain/capture.types.js';
import {
  type DraftChange,
  type DraftField,
  type DraftItem,
  draftItems,
  fieldOfSlot,
} from '../../domain/draft-items.js';
import { fertilizerFromText } from '../../domain/fertilizer.js';
import { markSlotDeferred } from '../../domain/household-planner.js';
import { plannedStartFromText } from '../../domain/planned-crop.js';
import {
  BARE_NUMBER,
  deferPlantingScale,
  PLANTING_SCALE_SLOT,
  withAreaUnit,
} from '../../domain/planting-scale.js';
import { applyCareTaskChoice } from '../capture-care-task-link.js';
import type { CaptureUnitContext } from './capture-build-context.js';
import {
  applySpeciesToDrafts,
  moveToUnit,
  plantingEvent,
} from './capture-draft-pure.js';
import {
  applySiteChoice,
  deferPlannedStart,
  releasePlannedStart,
} from './capture-garden-link.js';
import {
  QUALITY_VALUES,
  setHarvestUnit,
  withAnimalUnit,
} from './capture-harvest-draft.js';
import {
  canonicalGoalValues,
  canonicalSensitiveGroupValues,
  declinesFarmName,
  inferOutputTypeFromDomain,
  inferProductOutputType,
  parseAppliedAtFromText,
  parseQuantityFromText,
  pastDateFromText,
  setProfileDraftField,
} from './capture-support.js';

type Option = { value: string; label: string };
type Source = 'user_voice' | 'user_text';

export type DraftChangeReason =
  'UNREADABLE' | 'ASK_ITEM' | 'NOT_DONE_YET' | 'UNSUPPORTED_FIELD';

export interface DraftChangeResult {
  changed: boolean;
  problems: Array<{ field: DraftField; reason: DraftChangeReason }>;
  /** Work taken off the card, as it was with this turn's other changes. */
  dropped: DraftItem[];
}

/** What only the catalogues and the database know. */
export interface DraftChangeLookups {
  species(text: string): Promise<SpeciesCandidate | null>;
  product(text: string): Promise<{
    productKey: string;
    version: number;
    name: string;
    targetUses: Array<{ outputType: string }>;
  } | null>;
  location(
    text: string,
  ): Promise<{ provinceCode: string; communeCode: string } | null>;
  areaRegion(text: string): Promise<string | undefined>;
  /** Runs exactly what pressing that button runs. */
  press(drafts: CaptureDraftInput[], option: Option): Promise<boolean>;
}

export interface DraftChangeContext {
  /** The whole sentence, after corrections of misheard words. */
  text: string;
  source: Source;
  units: CaptureUnitContext[];
  askedSlot?: string;
  options: Option[];
  lookups: DraftChangeLookups;
}

/** One reading of an answer: the words said, or the button they point at. */
interface Reading {
  text: string;
  value?: string;
}

type Outcome = 'OK' | DraftChangeReason;

/** Buttons that mean "not now", whatever the question. */
const PUTS_OFF = ['defer', 'skip', 'unknown'];
const OUTPUT_TYPES = ['PRODUCE', 'MEAT', 'EGG', 'MILK', 'AQUA'];

/** The slot a field is put off under when it is not the one being asked. */
const DEFERRABLE: Partial<Record<DraftField, string>> = {
  area: 'areaM2',
  date: 'plannedStart',
  species: 'species',
  quantity: 'harvestQuantity',
  quality: 'harvestQuality',
  location: 'location',
  soil: 'soilType',
  pastInput: 'baselineInputNote',
  purpose: 'purpose',
  name: 'displayName',
  goals: 'goals',
  sensitiveGroups: 'sensitiveGroups',
};

/**
 * Fills, fixes, puts off or drops exactly what each change names. Every change
 * works on a copy of one piece of work and takes effect whole or not at all;
 * `drafts` is only touched once something was read.
 */
export async function applyDraftChanges(
  drafts: CaptureDraftInput[],
  heard: DraftChange[],
  ctx: DraftChangeContext,
): Promise<DraftChangeResult> {
  const items = draftItems(structuredClone(drafts));
  const changes = heard.filter(
    (change) => !onlyPoints(change, heard, items, ctx),
  );
  const before = snapshot(drafts);
  const problems: DraftChangeResult['problems'] = [];
  const report = (field: DraftField, reason: DraftChangeReason) => {
    if (!problems.some((item) => item.field === field)) {
      problems.push({ field, reason });
    }
  };
  const dropping = new Set<DraftItem>();
  for (const change of changes.filter(({ action }) => action === 'DROP')) {
    const target = change.item
      ? items[change.item - 1]
      : items.length === 1
        ? items[0]
        : undefined;
    if (target && (items.length === 1 || isNamed(ctx.text, target, items, ctx)))
      dropping.add(target);
    else report(change.field, 'ASK_ITEM');
  }
  const asked = ctx.askedSlot;
  const askedField = fieldOfSlot(asked);
  // "NPK, năm cân" answers the question first, so both are about that work.
  const answering = changes.some(
    ({ field, action, item }) =>
      action === 'SET' &&
      !item &&
      (field === askedField || (field === 'choice' && askedField)),
  );
  const askedItem = askedField
    ? itemAskedAbout(items, asked ?? '', askedField)
    : undefined;
  const elsewhere = changes
    .filter(({ field, said }) => field === 'unit' && said)
    .map(({ said }) => said ?? '');

  for (const raw of changes) {
    if (raw.action === 'DROP') continue;
    const change: DraftChange =
      raw.field === 'choice' && askedField && askedField !== 'choice'
        ? { ...raw, field: askedField }
        : raw;
    const { field } = change;
    const picked = pickedOption(change, askedField, ctx.options);
    if (picked === 'OUT_OF_RANGE') {
      report(field, 'UNREADABLE');
      continue;
    }
    if (picked?.value === 'review') continue;
    if (
      change.action === 'DEFER' ||
      (picked && PUTS_OFF.includes(picked.value))
    ) {
      defer(
        items.flatMap((item) => item.drafts),
        field === askedField ? (asked ?? '') : (DEFERRABLE[field] ?? ''),
        change.said ?? ctx.text,
      );
      continue;
    }
    const targets = targetsOf(change, items, {
      askedItem: answering || field === askedField ? askedItem : undefined,
      text: elsewhere.reduce((rest, said) => rest.replace(said, ' '), ctx.text),
      units: ctx.units,
    });
    if (targets.length === 0) {
      report(field, 'ASK_ITEM');
      continue;
    }
    for (const target of targets) {
      const outcome = await setField(target, change, picked, items, ctx);
      if (outcome !== 'OK' && !dropping.has(target)) report(field, outcome);
    }
  }

  const kept = items.filter((item) => !dropping.has(item));
  const next = kept.flatMap((item) => item.drafts);
  const changed = dropping.size > 0 || snapshot(next) !== before;
  if (changed) drafts.splice(0, drafts.length, ...next);
  return { changed, problems, dropped: [...dropping] };
}

/**
 * "Năm cân chứ. Luống cải ngọt" sometimes comes with "luống cải ngọt" or "cái
 * thứ hai" as a change of its own: it says which work the value beside it is
 * for, and that value already carries the number of that work.
 */
function onlyPoints(
  change: DraftChange,
  changes: DraftChange[],
  items: DraftItem[],
  ctx: DraftChangeContext,
): boolean {
  const { field, action, said } = change;
  if (items.length < 2 || action !== 'SET' || !said) return false;
  if (!['unit', 'choice', 'activity'].includes(field)) return false;
  const nth = !fieldOfSlot(ctx.askedSlot) && ORDINAL.test(said.toLowerCase());
  return changes.some((other) => {
    const target = items[(other.item ?? 0) - 1];
    return (
      other !== change &&
      other.action === 'SET' &&
      !['unit', 'choice', 'activity'].includes(other.field) &&
      target !== undefined &&
      (change.item === undefined || change.item === other.item) &&
      (nth || (field !== 'activity' && namesPlace(said, target, ctx)))
    );
  });
}

/** Values and what was put off; how a value was heard is not a change. */
function snapshot(drafts: CaptureDraftInput[]): string {
  return JSON.stringify(
    draftItems(drafts)
      .flatMap((item) => item.drafts)
      .map(({ payload, fieldProvenance }) => [
        Object.entries(payload).sort(([left], [right]) =>
          left < right ? -1 : 1,
        ),
        fieldProvenance
          .filter((entry) => entry.status === 'deferred')
          .map((entry) => entry.path)
          .sort(),
      ]),
  );
}

type Kind =
  | 'care'
  | 'input'
  | 'harvest'
  | 'planting'
  | 'farm'
  | 'household'
  | 'plan'
  | 'reschedule'
  | 'edit';

export function mainOf(drafts: CaptureDraftInput[]): {
  kind: Kind;
  main: CaptureDraftInput;
} | null {
  const main =
    drafts.find((draft) => draft.entityType === 'PRODUCTION_UNIT') ?? drafts[0];
  if (!main) return null;
  const kinds: Record<string, Kind> = {
    log_care_event: 'care',
    record_input_application: 'input',
    record_harvest: 'harvest',
    request_care_plan: 'plan',
    reschedule_care_task: 'reschedule',
    update_production_unit: 'edit',
  };
  const kind =
    kinds[String(main.payload.intent)] ??
    (main.entityType === 'FARM_PROFILE'
      ? 'farm'
      : main.entityType === 'HOUSEHOLD_PROFILE'
        ? 'household'
        : 'planting');
  return { kind, main };
}

/** The work the question on screen is about. */
function itemAskedAbout(
  items: DraftItem[],
  slot: string,
  field: DraftField,
): DraftItem | undefined {
  const waiting = items.find((item) =>
    item.drafts.some((draft) => draft.missingRequired.includes(slot)),
  );
  if (waiting) return waiting;
  const garden = items.find((item) => mainOf(item.drafts)?.kind === 'farm');
  if (garden && slot !== 'plannedStart' && slot !== PLANTING_SCALE_SLOT) {
    return garden;
  }
  return items.find((item) => {
    const found = mainOf(item.drafts);
    if (found?.kind !== 'planting') return false;
    return slot === PLANTING_SCALE_SLOT || field === 'area'
      ? !item.drafts.some((draft) => draft.payload.areaM2 !== undefined) ||
          (found.main.payload.domain !== 'CROP' &&
            found.main.payload.stockCount === undefined)
      : found.main.payload.planned === true;
  });
}

function targetsOf(
  change: DraftChange,
  items: DraftItem[],
  about: { askedItem?: DraftItem; text: string; units: CaptureUnitContext[] },
): DraftItem[] {
  if (items.length === 1) {
    return change.item && change.item > 1 ? [] : [...items];
  }
  const named = items.filter((item) => namesPlace(about.text, item, about));
  if (change.item) {
    const target = items[change.item - 1];
    if (!target) return [];
    // "Cải ngọt là năm cân" with the number of the other bed, or "năm cân chứ"
    // with a number the user never hinted at: ask, do not trust the guess.
    if (change.field !== 'unit' && named.length > 0) {
      return named.includes(target) ? [target] : [];
    }
    if (
      target === about.askedItem ||
      ONE_KIND_ONLY.includes(change.field) ||
      isNamed(about.text, target, items, about)
    ) {
      return [target];
    }
  }
  if (about.askedItem) {
    return change.field !== 'unit' &&
      named.length > 0 &&
      !named.includes(about.askedItem)
      ? []
      : [about.askedItem];
  }
  return change.field === 'date' &&
    named.length === 0 &&
    careTaskTypesFromText(about.text).length === 0 &&
    items.every((item) => mainOf(item.drafts)?.kind === 'care')
    ? [...items]
    : [];
}

/** Only one kind of work has these, so saying the value says the work. */
const ONE_KIND_ONLY: DraftField[] = ['product', 'count', 'species', 'choice'];
const NTH_WORK =
  /(?<!\p{L})(?:cái|việc|mục|số)\s+(?:(?:thứ\s+)?(?:nhất|một|hai|ba|tư|bốn|năm|\d)|đầu|cuối|trên|dưới|trước|sau)(?!\p{L})/iu;
const INPUT_NOUN: Record<string, RegExp> = {
  fertilizing: /(?<!\p{L})phân(?!\p{L})/iu,
  pesticide_application: /(?<!\p{L})thuốc(?!\p{L})/iu,
  vaccination: /(?<!\p{L})(?:vắc\s*xin|mũi)(?!\p{L})/iu,
};

/** The sentence itself points at this work: its place, action or position. */
function isNamed(
  text: string,
  item: DraftItem,
  items: DraftItem[],
  about: { units: CaptureUnitContext[] },
): boolean {
  const { payload } = item.drafts[0] ?? { payload: {} };
  const eventType = String(payload.eventType ?? '');
  const verb = actionForItem({
    intent: String(payload.intent ?? ''),
    slots: { eventType },
  });
  return (
    namesPlace(text, item, about) ||
    (verb !== undefined && hasAction(text, verb)) ||
    (INPUT_NOUN[eventType]?.test(text.normalize('NFC')) ?? false) ||
    careTaskTypesFromText(text).includes(eventType) ||
    (payload.intent === 'create_crop_planting' &&
      /(?<!\p{L})(?:trồng|nuôi|đàn|chuồng|con)(?!\p{L})/iu.test(
        text.normalize('NFC'),
      ) &&
      items.filter(
        ({ drafts }) => drafts[0]?.payload.intent === 'create_crop_planting',
      ).length === 1) ||
    NTH_WORK.test(text.normalize('NFC'))
  );
}

function namesPlace(
  text: string,
  item: DraftItem,
  { units }: { units: CaptureUnitContext[] },
): boolean {
  const said = ` ${normalizeText(text).replace(/[^a-z0-9]+/g, ' ')} `;
  const names = item.drafts.flatMap((draft) => {
    const unit = units.find(
      (entry) => entry.id === (draft.payload.unitId ?? draft.targetId),
    );
    return [
      unit?.speciesLabel,
      unit?.site.name,
      draft.payload.speciesLabel,
      draft.entityType === 'SITE' ? draft.payload.name : undefined,
    ];
  });
  return names.some((name) => {
    const plain =
      typeof name === 'string'
        ? normalizeText(name)
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
        : '';
    return plain !== '' && said.includes(` ${plain} `);
  });
}

const ORDINALS: Record<string, number> = {
  nhất: 1,
  một: 1,
  hai: 2,
  ba: 3,
  tư: 4,
  bốn: 4,
  năm: 5,
  sáu: 6,
  bảy: 7,
  tám: 8,
};
const ORDINAL =
  /^(?:(?:lấy|chọn)\s+)?(?:(?<noun>cái|loại|lựa chọn|phương án|mục|nút|số)\s+)?(?:(?<nth>thứ\s+)?(?<number>nhất|một|hai|ba|tư|bốn|năm|sáu|bảy|tám|\d)|(?<edge>đầu(?:\s+tiên)?|cuối(?:\s+cùng)?))(?:\s+(?:ấy|đó|kia|này|nha|nhé|ạ|á|đi|thôi|luôn|em))*$/u;

/** "Cái thứ hai", counted here; "thứ hai" on its own is a Monday. */
function pickedOption(
  change: DraftChange,
  askedField: DraftField | undefined,
  options: Option[],
): Option | 'OUT_OF_RANGE' | undefined {
  if (change.field !== askedField || options.length === 0) return change.option;
  const said = (change.said ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const match = ORDINAL.exec(said)?.groups;
  if (!match) return change.option;
  if (match.edge) {
    // The last buttons only put the question off or show the card.
    const answers = options.filter(
      ({ value }) => ![...PUTS_OFF, 'review'].includes(value),
    );
    return (
      (match.edge.startsWith('đầu') ? answers[0] : answers.at(-1)) ??
      'OUT_OF_RANGE'
    );
  }
  if (!match.noun && (!match.nth || change.field === 'date')) {
    return change.option;
  }
  const number = ORDINALS[match.number ?? ''] ?? Number(match.number);
  return options[number - 1] ?? 'OUT_OF_RANGE';
}

function defer(
  drafts: CaptureDraftInput[],
  slot: string,
  rawText: string,
): void {
  if (slot === 'harvestQuantity' || slot === 'harvestQuality') {
    const key = slot === 'harvestQuantity' ? 'quantity' : 'quality';
    for (const { payload } of drafts) {
      if (payload.intent === 'record_harvest' && payload[key] === undefined) {
        payload[`${key}Unknown`] = true;
      }
    }
    return;
  }
  if (['plannedStart', 'expectedStartAt', 'startDate'].includes(slot)) {
    deferPlannedStart(drafts, rawText);
  }
  if (slot === PLANTING_SCALE_SLOT) deferPlantingScale(drafts, rawText);
  if (slot) markSlotDeferred(drafts, slot, rawText);
}

/** Tries each reading in order on a copy; the work changes only when one fits. */
async function setField(
  item: DraftItem,
  change: DraftChange,
  picked: Option | undefined,
  items: DraftItem[],
  ctx: DraftChangeContext,
): Promise<Outcome> {
  const found = mainOf(item.drafts);
  if (!found) return 'UNREADABLE';
  // "Hôm qua. Cái thứ hai" quoted by its second half: the day is in the first.
  const pointsOnly =
    change.field === 'date' &&
    !picked &&
    /^\s*(?:cái|việc|mục)\s+thứ\s+\p{L}+\s*$/iu.test(
      (change.said ?? '').normalize('NFC'),
    );
  const said: Reading = { text: pointsOnly ? ctx.text : (change.said ?? '') };
  const button: Reading | null = picked
    ? { text: picked.label, value: picked.value }
    : null;
  const isDrug =
    found.kind === 'input' && found.main.payload.eventType !== 'fertilizing';
  // Counted from the list by the server, not chosen by the model.
  const counted = picked !== undefined && picked !== change.option;
  const readings =
    change.field === 'product' && !isDrug && button
      ? [button, said]
      : button && counted
        ? [button]
        : button && !(change.field === 'product' && isDrug)
          ? [said, button]
          : [said];
  let outcome: Outcome = 'UNREADABLE';
  for (const reading of readings) {
    const drafts = structuredClone(item.drafts);
    outcome = await writeField(drafts, change.field, reading, items, ctx);
    if (outcome === 'OK') {
      item.drafts = drafts;
      return 'OK';
    }
    if (outcome !== 'UNREADABLE') return outcome;
  }
  return outcome;
}

async function writeField(
  drafts: CaptureDraftInput[],
  field: DraftField,
  reading: Reading,
  items: DraftItem[],
  ctx: DraftChangeContext,
): Promise<Outcome> {
  const found = mainOf(drafts);
  if (!found) return 'UNREADABLE';
  const { kind, main } = found;
  const { text, value } = reading;
  const { source, units, lookups } = ctx;
  const set = (
    path: string,
    next: unknown,
    draft = main,
    status: FieldProvenance['status'] = 'confirmed',
  ) =>
    setProfileDraftField(draft, path, next, source, status, {
      confidence: 1,
      rawValue: text,
    });
  const unit = units.find(
    (entry) => entry.id === (main.payload.unitId ?? main.targetId),
  );
  const statusOf = (quote: string): FieldProvenance['status'] =>
    saidApprox(ctx.text, quote) || saidApprox(ctx.text, text)
      ? 'approx'
      : 'confirmed';

  switch (field) {
    case 'unit': {
      if (!['care', 'input', 'harvest', 'plan', 'edit'].includes(kind)) {
        return 'UNSUPPORTED_FIELD';
      }
      const next =
        units.find((entry) => entry.id === value) ??
        matchCareUnitByText(units, text);
      if (!next) return 'UNREADABLE';
      const label = `${next.speciesLabel} - ${next.site.name}`;
      if (kind === 'plan' || kind === 'edit') {
        return (await lookups.press(drafts, { value: next.id, label }))
          ? 'OK'
          : 'UNREADABLE';
      }
      moveToUnit(main, next, source);
      if (kind === 'harvest') setHarvestUnit(main, next, source);
      main.payload.unitLabel = label;
      return 'OK';
    }
    case 'activity': {
      if (kind !== 'care') return 'UNREADABLE';
      const types = [
        ...new Set(
          (value ? [value] : careTaskTypesFromText(text)).map((type) =>
            type === 'check' ? 'observation' : type,
          ),
        ),
      ];
      const [type] = types;
      if (
        types.length !== 1 ||
        !(CARE_EVENT_TYPES as readonly string[]).includes(type ?? '')
      ) {
        return 'UNREADABLE';
      }
      if (main.payload.eventType !== type) forgetTask(main);
      set('eventType', type);
      return 'OK';
    }
    case 'date':
      return writeDate(drafts, kind, main, text, items, set);
    case 'product': {
      if (kind !== 'input') return 'UNSUPPORTED_FIELD';
      if (main.payload.eventType === 'fertilizing') {
        const name =
          fertilizerFromText(text) ?? fertilizerFromText(`phân ${text}`);
        if (!name) return 'UNREADABLE';
        set('productText', name);
        forget(main, 'productKey');
        forget(main, 'productVersion');
        return 'OK';
      }
      const product = await lookups.product(text);
      if (!product) return 'UNREADABLE';
      set('productKey', product.productKey);
      set('productVersion', product.version);
      set('productText', product.name);
      const output = main.fieldProvenance.find(
        (entry) => entry.path === 'outputType',
      );
      if (
        !main.payload.outputType ||
        (output?.source === 'context' &&
          !inferOutputTypeFromDomain(unit?.domain))
      ) {
        const outputType = inferProductOutputType(product);
        if (outputType) {
          setProfileDraftField(
            main,
            'outputType',
            outputType,
            'context',
            'auto',
          );
        } else forget(main, 'outputType');
      }
      return 'OK';
    }
    case 'quantity': {
      if (RANGE.test(text.normalize('NFC').toLowerCase())) return 'UNREADABLE';
      if (kind === 'input') {
        const quantity = parseQuantityFromText(text);
        if (!quantity) return 'UNREADABLE';
        set('quantity', quantity, main, statusOf(text));
        return 'OK';
      }
      if (kind !== 'harvest') return 'UNSUPPORTED_FIELD';
      const amount = parseHarvestAmount(
        withAnimalUnit(text, {
          ...(unit
            ? { domain: unit.domain, speciesLabel: unit.speciesLabel }
            : {}),
          ...(typeof main.payload.outputType === 'string'
            ? { outputType: main.payload.outputType }
            : {}),
        }),
      );
      if (!amount) return 'UNREADABLE';
      const approx = amount.approx || statusOf(text) === 'approx';
      set('quantity', amount.value, main, approx ? 'approx' : 'confirmed');
      main.payload.quantityUnit = amount.unit;
      if (approx) main.payload.quantityApprox = true;
      else delete main.payload.quantityApprox;
      delete main.payload.quantityUnknown;
      return 'OK';
    }
    case 'area': {
      if (!['planting', 'farm', 'edit'].includes(kind)) {
        return 'UNSUPPORTED_FIELD';
      }
      const area = await readArea(text, lookups);
      if (!area) return 'UNREADABLE';
      const holder =
        kind === 'planting'
          ? (drafts.find((draft) => draft.entityType === 'SITE') ?? main)
          : main;
      set('areaM2', area.value, holder, statusOf(area.quote));
      return 'OK';
    }
    case 'count': {
      if (kind !== 'planting' && kind !== 'edit') return 'UNSUPPORTED_FIELD';
      const crop = (unit?.domain ?? main.payload.domain ?? 'CROP') === 'CROP';
      if (RANGE.test(text.normalize('NFC').toLowerCase())) return 'UNREADABLE';
      const said = BARE_NUMBER.test(normalizeText(text))
        ? `${text} ${crop ? 'cây' : 'con'}`
        : text;
      const count = crop
        ? parsePlantCountFromText(said)
        : parseCountFromText(said);
      if (!count) return 'UNREADABLE';
      set(
        crop ? 'plantCount' : 'stockCount',
        count.value,
        main,
        statusOf(count.quote),
      );
      return 'OK';
    }
    case 'species': {
      if (kind !== 'planting') return 'UNSUPPORTED_FIELD';
      const species = await lookups.species(text);
      if (!species) return 'UNREADABLE';
      const { domain } = main.payload;
      if (species.domain && domain && species.domain !== domain) {
        // A flock instead of a bed changes everything else that was asked.
        return 'UNSUPPORTED_FIELD';
      }
      const site = drafts.find((draft) => draft.entityType === 'SITE');
      const name = site?.payload.name;
      const named = site?.fieldProvenance.find(
        (entry) => entry.path === 'name',
      );
      const ownName = named && named.source !== 'default';
      if (!applySpeciesToDrafts(drafts, species, source, text)) {
        return 'UNREADABLE';
      }
      if (site && ownName) {
        site.payload.name = name;
        named.value = name;
      }
      return 'OK';
    }
    case 'outputType': {
      if (kind !== 'input' && kind !== 'harvest') return 'UNSUPPORTED_FIELD';
      const output =
        value && OUTPUT_TYPES.includes(value)
          ? value
          : inferOutputTypeFromText(text);
      if (!output) return 'UNREADABLE';
      set('outputType', output);
      return 'OK';
    }
    case 'quality': {
      if (kind !== 'harvest') return 'UNSUPPORTED_FIELD';
      const quality =
        value && QUALITY_VALUES.includes(value)
          ? value
          : parseHarvestQuality(text);
      if (!quality) return 'UNREADABLE';
      set('quality', quality);
      delete main.payload.qualityUnknown;
      return 'OK';
    }
    case 'location': {
      if (kind !== 'farm' && kind !== 'household') return 'UNSUPPORTED_FIELD';
      const place = await lookups.location(text);
      if (!place) return 'UNREADABLE';
      set('provinceCode', place.provinceCode);
      set('communeCode', place.communeCode);
      return 'OK';
    }
    case 'soil':
    case 'pastInput':
    case 'purpose': {
      if (kind !== 'farm') return 'UNSUPPORTED_FIELD';
      const words = plainWords(text, 200);
      if (!words) return 'UNREADABLE';
      const path = {
        soil: 'soilType',
        pastInput: 'baselineInputNote',
        purpose: 'purpose',
      };
      set(path[field], words);
      return 'OK';
    }
    case 'name': {
      if (kind !== 'farm' && kind !== 'household') return 'UNSUPPORTED_FIELD';
      if (kind === 'farm' && declinesFarmName(text)) {
        return markSlotDeferred(drafts, 'farmName', text) ? 'OK' : 'UNREADABLE';
      }
      const words = plainWords(text, 100);
      if (!words) return 'UNREADABLE';
      set('displayName', words);
      return 'OK';
    }
    case 'goals':
    case 'sensitiveGroups': {
      if (kind !== 'household') return 'UNSUPPORTED_FIELD';
      const spoken = value ?? extractHouseholdSlots(text).slots[field] ?? text;
      const values =
        field === 'goals'
          ? canonicalGoalValues(spoken).filter(isHouseholdGoal)
          : canonicalSensitiveGroupValues(spoken).filter(isSensitiveGroup);
      if (values.length === 0) return 'UNREADABLE';
      set(field, [...new Set(values)]);
      return 'OK';
    }
    case 'choice': {
      const chosen = value
        ? await lookups.press(drafts, { value, label: text })
        : applySiteChoice(drafts, text) ||
          applyCareTaskChoice(drafts, text, toVietnamDateString());
      return chosen ? 'OK' : 'UNREADABLE';
    }
  }
}

function plainWords(text: string, limit: number): string {
  return text
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’.!?,;]+$/g, '')
    .slice(0, limit)
    .trim();
}

/** An answer given earlier must not come back from the saved diary body. */
function forget(draft: CaptureDraftInput, path: string): void {
  delete draft.payload[path];
  const { body } = draft.payload;
  if (body && typeof body === 'object') {
    delete (body as Record<string, unknown>)[path];
  }
  draft.fieldProvenance = draft.fieldProvenance.filter(
    (entry) => entry.path !== path,
  );
}

/** Weeding does not finish the watering that was due. */
function forgetTask({ payload }: CaptureDraftInput): void {
  for (const key of [
    'careTaskId',
    'careTaskIds',
    'careTaskLabel',
    'careTaskChoice',
    'careTaskOptions',
  ]) {
    delete payload[key];
  }
}

/** "Hai ba cân", "năm bảy con": somewhere between two numbers. */
const RANGE =
  /(?<!(?:mươi|mười|trăm|linh|lẻ)\s)(?<!\p{L})(?:một|hai|ba|bốn|năm|sáu|bảy|tám)\s+(?:hai|ba|bốn|năm|sáu|bảy|tám|chín)(?!\p{L})/u;

/** Here "mười mét" can only be an area, and "bốn mét nhân năm mét" is 20. */
async function readArea(
  said: string,
  lookups: DraftChangeLookups,
): Promise<{ value: number; quote: string } | null> {
  const text = said.normalize('NFC').toLowerCase();
  if (RANGE.test(text)) return null;
  const region = await lookups.areaRegion(text);
  const sides = text.replace(/\s+nhân(?:\s+với)?\s+/gu, ' x ');
  const direct = parseAreaFromText(sides, region);
  if (direct) return direct;
  // One side of the bed alone is not its size.
  if (/(?<!\p{L})dài(?!\p{L})/u.test(text)) return null;
  return parseAreaFromText(
    withAreaUnit(
      text.replace(
        /(?<=[\p{L}\p{N}]\s*)(?<!\p{L})(?:mét|m)(?![\p{L}\p{N}²])/u,
        ' mét vuông',
      ),
    ),
    region,
  );
}

const AHEAD =
  /(?<!\p{L})(?:mai|(?:ngày|bữa|hôm|sáng|trưa|chiều|tối) mốt|ngày kia|(?:tuần|tháng) (?:sau|tới))(?!\p{L})|^mốt(?!\p{L})/u;
// "Cái thứ hai" is the second one, not a Monday.
const WEEKDAY =
  /(?<!\b(?:cai|viec|muc|luong|chuong|so)\s+)\b(?:thu (?:hai|ba|tu|nam|sau|bay|[2-7])|chu nhat)\b/;

/** The day finished work happened; never a guess, never a day still ahead. */
export function readPastDay(
  said: string,
  now = new Date(),
):
  | { value: string; at: Date; timePrecision: 'EXACT' | 'DAY' }
  | 'NOT_DONE_YET'
  | 'UNREADABLE' {
  const text = said.normalize('NFC').toLowerCase().trim();
  if (
    AHEAD.test(text) ||
    namesFutureDay(text) ||
    namesFutureDay(`ngày ${text}`)
  ) {
    return 'NOT_DONE_YET';
  }
  if (WEEKDAY.test(normalizeText(text))) return 'UNREADABLE';
  const today = toVietnamDateString(now);
  const spoken = parseVietnameseDate(text, today);
  const day =
    pastDateFromText(text, now) ?? (spoken && spoken <= today ? spoken : null);
  if (!day) return 'UNREADABLE';
  const exact = parseAppliedAtFromText(text, now);
  if (exact && toVietnamDateString(exact.at) === day) return exact;
  const { appliedAt } = parseSingleAppliedAt(day);
  return { value: day, at: appliedAt, timePrecision: 'DAY' };
}

function writeDate(
  drafts: CaptureDraftInput[],
  kind: Kind,
  main: CaptureDraftInput,
  text: string,
  items: DraftItem[],
  set: (path: string, value: unknown, draft?: CaptureDraftInput) => void,
): Outcome {
  if (kind === 'reschedule') {
    const today = toVietnamDateString();
    const day = parseVietnameseDate(text, today);
    if (!day || day < today) return 'UNREADABLE';
    set('dueDate', day);
    const time = parseVietnameseTime(text);
    if (time) set('dueTime', time);
    return 'OK';
  }
  if (kind === 'planting' || kind === 'farm') {
    const ahead = plannedStartFromText(text);
    const farm = items
      .flatMap((item) => item.drafts)
      .find((draft) => draft.entityType === 'FARM_PROFILE');
    if (kind === 'farm') {
      if (!ahead) return 'UNREADABLE';
      const previous = main.payload.expectedStartAt;
      set('expectedStartAt', ahead);
      releasePlannedStart(
        items.flatMap((item) => item.drafts),
        previous,
      );
      return 'OK';
    }
    const past = ahead ? null : readPastDay(text);
    if (past && typeof past === 'string') return past;
    const day = ahead ?? (past ? toVietnamDateString(past.at) : '');
    const previous = main.payload.startDate;
    const wasPlanned = main.payload.planned === true;
    set('startDate', day);
    main.warnings = main.warnings.filter(
      (warning) => !warning.startsWith('Chưa rõ ngày trồng'),
    );
    const today = toVietnamDateString();
    if (day > today && !wasPlanned) {
      main.payload.planned = true;
      // Nothing happened yet, so there is no diary entry.
      const diary = drafts.findIndex(
        (draft) => draft.entityType === 'EVENT_LOG',
      );
      if (diary >= 0) drafts.splice(diary, 1);
    } else if (day < today && wasPlanned) {
      delete main.payload.planned;
      drafts.push(
        plantingEvent({
          domain: main.payload.domain,
          siteRef: main.payload.siteRef,
          unitRef: main.payload.localRef,
          note: text,
          source: 'user_text',
        }),
      );
    }
    const garden = farm?.payload.expectedStartAt;
    if (
      farm &&
      typeof garden === 'string' &&
      garden.slice(0, 10) === String(previous).slice(0, 10)
    ) {
      set('expectedStartAt', day, farm);
    }
    return 'OK';
  }
  if (kind !== 'care' && kind !== 'input' && kind !== 'harvest') {
    return 'UNSUPPORTED_FIELD';
  }
  const past = readPastDay(text);
  if (typeof past === 'string') return past;
  set('occurredAt', past.at.toISOString());
  set('timePrecision', past.timePrecision);
  if (kind === 'input') set('appliedAt', past.value);
  return 'OK';
}
