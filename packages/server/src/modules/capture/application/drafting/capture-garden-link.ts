import type { CaptureDraftInput } from '../../../../shared/context/capture-draft.js';
import { displayDate } from '../../../../shared/text/display-date.js';
import { normalizeText } from '../../../../shared/text/text.util.js';
import { addDaysToDateString } from '../../../../shared/time/vietnam-time.js';
import {
  findDuplicateSite,
  type SiteLike,
  summarizeGardenArea,
} from '../../../farm-records/domain/farm-records.js';
import { toVnDateString } from '../../../safety-decision/domain/safety-time.js';
import {
  applyPlannedStart,
  renameAutoNamedSite,
} from './capture-draft-pure.js';
import { AREA_WARNING, setProfileDraftField } from './capture-support.js';

export interface GardenState {
  areaM2: number | null;
  sites: SiteLike[];
}

const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' ? value : null;

const isNewSite = (draft: CaptureDraftInput): boolean =>
  draft.entityType === 'SITE' &&
  draft.operation === 'CREATE' &&
  typeof draft.payload.reuseSiteId !== 'string';

/**
 * Recomputes everything that follows from other data: the name and duplicate
 * check of a new place, the day of the planting entry and the area warning.
 * Safe to run again after every correction.
 */
export function linkGardenDrafts(
  drafts: CaptureDraftInput[],
  garden: GardenState,
  now: Date,
): void {
  linkSites(drafts, garden.sites);
  linkPlannedStart(drafts);
  alignPlantingDay(drafts, now);
  warnOverArea(drafts, garden);
}

function linkSites(drafts: CaptureDraftInput[], sites: SiteLike[]): void {
  const taken = new Set(sites.map((site) => normalizeText(site.name)));
  // ponytail: onboarding has its own question budget, so it numbers the place
  // instead of asking; ask there too if households onboard more than once.
  const mayAsk = !drafts.some(
    (draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
  );
  for (const draft of drafts) {
    const site = sites.find((item) => item.id === draft.payload.reuseSiteId);
    if (!site) continue;
    setProfileDraftField(draft, 'name', site.name, 'context', 'confirmed');
    setProfileDraftField(draft, 'siteType', site.type, 'context', 'confirmed');
    if (draft.payload.areaM2 === undefined && site.areaM2 !== null) {
      setProfileDraftField(
        draft,
        'areaM2',
        site.areaM2,
        'context',
        'confirmed',
      );
    }
  }
  for (const draft of drafts.filter(isNewSite)) {
    const { payload } = draft;
    delete payload.duplicateSiteId;
    const unit = drafts.find(
      (item) =>
        item.entityType === 'PRODUCTION_UNIT' &&
        item.payload.siteRef === payload.localRef,
    );
    if (!unit?.payload.speciesLabel) continue;
    renameAutoNamedSite(drafts, draft);
    const name = String(payload.name ?? '');
    const duplicate = findDuplicateSite(
      {
        type: String(payload.siteType),
        name,
        areaM2: numberOrNull(payload.areaM2),
      },
      sites,
    );
    if (duplicate && mayAsk && payload.siteChoice !== 'new') {
      payload.duplicateSiteId = duplicate.id;
      continue;
    }
    let unique = name;
    for (let n = 2; taken.has(normalizeText(unique)); n += 1) {
      unique = `${name} ${n}`;
    }
    taken.add(normalizeText(unique));
    if (unique === name) continue;
    payload.name = unique;
    const entry = draft.fieldProvenance.find((item) => item.path === 'name');
    if (entry) entry.value = unique;
  }
}

/** "Dự kiến trồng tuần sau" is one day for the garden and its planned crops. */
function linkPlannedStart(drafts: CaptureDraftInput[]): void {
  const planned = drafts.filter((draft) => draft.payload.planned === true);
  const profile = drafts.find((draft) => draft.entityType === 'FARM_PROFILE');
  if (!profile || planned.length === 0) return;
  const expected = profile.payload.expectedStartAt;
  if (typeof expected === 'string') {
    applyPlannedStart(drafts, expected.slice(0, 10), 'context', expected);
    return;
  }
  const first = planned.find((draft) => draft.payload.startDate);
  if (!first) return;
  setProfileDraftField(
    profile,
    'expectedStartAt',
    first.payload.startDate,
    'context',
    'auto',
  );
}

/** "Ở sau nhà", "ở luống 2" are spots at home, not another commune. */
const NAMES_PLACE =
  /(?<!\p{L})(?:(?:ở|tại)\s+(?!(?:nhà|đây|đó|sau|trước|cạnh|gần|trong|ngoài|trên|dưới|bên|đầu|cuối|góc|khu|luống|vườn|ruộng|chậu|ao|chuồng)(?!\p{L}))\p{L}|(?:tỉnh|thành phố|huyện|quận|thị trấn|xã|phường)\s+\p{L})/u;

export function namesPlace(text: string): boolean {
  return NAMES_PLACE.test(text.normalize('NFC').toLowerCase());
}

/** The garden draft whose address nobody told, only borrowed from the home. */
export function hasBorrowedLocation(draft: CaptureDraftInput): boolean {
  return draft.fieldProvenance.some(
    ({ path, source }) => path === 'communeCode' && source === 'context',
  );
}

/**
 * A new garden is at home until told otherwise. A place that was named but not
 * recognised is asked about; only "để sau" lets the home address stand in.
 */
export function borrowHomeLocation(
  drafts: CaptureDraftInput[],
  home: { provinceCode?: string | null; communeCode?: string | null },
  unknownPlace: string | null,
): void {
  const farm = drafts.find(
    ({ payload }) => payload.intent === 'declare_farm_profile',
  );
  if (!farm) return;
  const told =
    farm.payload.provinceCode &&
    farm.payload.communeCode &&
    !hasBorrowedLocation(farm);
  const without = (...paths: string[]) =>
    farm.fieldProvenance.filter(({ path }) => !paths.includes(path));
  if (told) {
    farm.fieldProvenance = without('location');
    return;
  }
  if (unknownPlace) {
    delete farm.payload.provinceCode;
    delete farm.payload.communeCode;
    farm.fieldProvenance = [
      ...without('provinceCode', 'communeCode', 'location'),
      {
        path: 'location',
        value: null,
        rawValue: unknownPlace,
        source: 'user_text',
        status: 'unknown',
      },
    ];
    return;
  }
  const asked = farm.fieldProvenance.some(
    ({ path, status }) => path === 'location' && status === 'unknown',
  );
  if (asked || !home.provinceCode || !home.communeCode) return;
  farm.fieldProvenance = without('provinceCode', 'communeCode', 'location');
  for (const path of ['provinceCode', 'communeCode'] as const) {
    setProfileDraftField(farm, path, home[path], 'context', 'auto');
  }
}

const START_WARNING = 'Chưa rõ ngày trồng';

/** "Chưa biết khi nào": a week ahead stands in, and the card says so. */
export function deferPlannedStart(
  drafts: CaptureDraftInput[],
  text: string,
): boolean {
  const waiting = drafts.filter(
    (draft) => draft.payload.planned === true && !draft.payload.startDate,
  );
  const day = addDaysToDateString(toVnDateString(new Date()), 7);
  if (!applyPlannedStart(drafts, day, 'default', text)) return false;
  for (const draft of waiting) {
    draft.warnings.push(
      `${START_WARNING} nên mình tạm để ${displayDate(day)}. Bạn sửa lại khi chốt được ngày.`,
    );
  }
  return true;
}

/** Crops that followed the garden's old day take its new one when relinked. */
export function releasePlannedStart(
  drafts: CaptureDraftInput[],
  previous: unknown,
): void {
  for (const draft of drafts) {
    if (draft.payload.planned !== true || !draft.payload.startDate) continue;
    if (
      String(draft.payload.startDate).slice(0, 10) !==
      String(previous).slice(0, 10)
    ) {
      continue;
    }
    delete draft.payload.startDate;
    draft.warnings = draft.warnings.filter(
      (warning) => !warning.startsWith(START_WARNING),
    );
  }
}

/** A bed planted last week gets its diary entry on that day, not today. */
function alignPlantingDay(drafts: CaptureDraftInput[], now: Date): void {
  for (const unit of drafts) {
    if (unit.entityType !== 'PRODUCTION_UNIT') continue;
    const { startDate, localRef } = unit.payload;
    const event = drafts.find(
      (draft) =>
        draft.entityType === 'EVENT_LOG' &&
        typeof localRef === 'string' &&
        draft.payload.unitRef === localRef,
    );
    const entry = event?.fieldProvenance.find(
      (item) => item.path === 'occurredAt',
    );
    // The farmer's own correction of the entry stays.
    if (!event || entry?.source !== 'default') continue;
    if (typeof startDate !== 'string') continue;
    const started = new Date(startDate);
    if (Number.isNaN(started.getTime())) continue;
    const past = toVnDateString(started) < toVnDateString(now);
    const occurredAt = (past ? started : now).toISOString();
    event.payload.occurredAt = occurredAt;
    event.payload.timePrecision = 'DAY';
    entry.value = occurredAt;
  }
}

function warnOverArea(drafts: CaptureDraftInput[], garden: GardenState): void {
  for (const draft of drafts) {
    draft.warnings = draft.warnings.filter(
      (warning) => !warning.startsWith(AREA_WARNING),
    );
  }
  const newSites = drafts.filter(isNewSite);
  const profile = drafts.find(
    (draft) =>
      draft.entityType === 'FARM_PROFILE' &&
      typeof draft.payload.areaM2 === 'number',
  );
  const target = profile ?? newSites[0];
  if (!target) return;
  const summary = summarizeGardenArea(
    numberOrNull(profile?.payload.areaM2) ?? garden.areaM2,
    [
      ...garden.sites,
      ...newSites.map((site) => ({
        areaM2: numberOrNull(site.payload.areaM2),
      })),
    ],
  );
  if (summary.remainingM2 === null || summary.remainingM2 >= 0) return;
  const format = (value: number) =>
    new Intl.NumberFormat('vi-VN').format(value);
  target.warnings.push(
    `${AREA_WARNING} (${format(summary.allocatedM2)} m²) đang lớn hơn diện tích vườn (${format(summary.gardenM2 ?? 0)} m²). Bạn kiểm tra lại giúp mình.`,
  );
}

/** Answer to "write into the place you have, or make a new one?". */
export function applySiteChoice(
  drafts: CaptureDraftInput[],
  answer: string,
  label = '',
): boolean {
  const pending = drafts.filter(
    (draft) => typeof draft.payload.duplicateSiteId === 'string',
  );
  if (pending.length === 0) return false;
  const text = normalizeText(`${answer} ${label}`);
  const wantsNew = /site_new|\b(?:moi|khac|them luong|them noi)\b/.test(text);
  const wantsReuse =
    /site_reuse|\b(?:dang co|co roi|cu|vao do|noi do|luong do|dung lai)\b/.test(
      text,
    );
  if (wantsNew === wantsReuse) return false;
  for (const { payload } of pending) {
    if (wantsNew) payload.siteChoice = 'new';
    else payload.reuseSiteId = payload.duplicateSiteId;
    delete payload.duplicateSiteId;
  }
  return true;
}
