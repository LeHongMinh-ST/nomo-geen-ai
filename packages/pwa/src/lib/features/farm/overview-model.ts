import type {
	DiagnosisHealthCase,
	DiagnosisHealthView,
	FarmProfileResponse,
	FarmProfileSite,
	FarmProfileUnit,
	FarmRecordEvent,
	FarmUnitGrowth,
} from '#lib/kernel/api';
import { productionProfileCopy } from './constants';
import { type BadgeTone, formatDateLabel, vietnamDateKey } from './profile-model';

export const farmViews = ['garden', 'care', 'plan', 'health', 'product'] as const;
export type FarmView = (typeof farmViews)[number];

const copy = productionProfileCopy.main;

/** Links made before the page was split still point at a block of it. */
const viewByAnchor: Record<string, FarmView> = {
	'farm-garden-heading': 'garden',
	'farm-care-heading': 'care',
	'farm-plan-heading': 'plan',
	'farm-reminders-heading': 'plan',
	'farm-health-heading': 'health',
	'farm-yield-heading': 'product',
	'farm-safety-heading': 'product',
};

/** Which screen of the garden profile an address opens; null is the garden itself. */
export function farmViewOf(url: {
	hash: string;
	searchParams: Pick<URLSearchParams, 'get'>;
}): FarmView | null {
	const view = farmViews.find((item) => item === url.searchParams.get('view'));
	if (view) return view;
	const anchored = viewByAnchor[url.hash.replace(/^#/, '')];
	if (anchored) return anchored;
	return url.searchParams.get('taskId') ? 'plan' : null;
}

const plantArt = [
	'leafy',
	'slim',
	'cabbage',
	'carrot',
	'tomato',
	'chili',
	'eggplant',
	'cucumber',
	'melon',
	'pumpkin',
	'rice',
	'corn',
	'citrus',
	'mango',
	'coffee',
	'banana',
	'flower',
	'mushroom',
] as const;
const livestockArt = [
	'chicken',
	'duck',
	'goose',
	'pig',
	'cattle',
	'buffalo',
	'goat',
	'rabbit',
] as const;
const waterArt = [
	'fish',
	'carp',
	'catfish',
	'eel',
	'shrimp',
	'crab',
	'snail',
	'clam',
	'frog',
] as const;
export type ArtKind =
	(typeof plantArt)[number] | (typeof livestockArt)[number] | (typeof waterArt)[number];

/** Words in a species name and the drawing they mean; the first match wins ("bắp cải" before "bắp"). */
const artWords: Record<string, { fallback: ArtKind; words: [ArtKind, string[]][] }> = {
	CROP: {
		fallback: 'slim',
		words: [
			['cabbage', ['bắp cải', 'cải bắp', 'cải thảo', 'su hào']],
			['carrot', ['cà rốt', 'củ cải', 'củ dền', 'khoai', 'sắn']],
			['leafy', ['cải', 'xà lách', 'rau diếp', 'súp lơ']],
			['tomato', ['cà chua']],
			['chili', ['ớt']],
			['eggplant', ['cà tím', 'cà pháo', 'cà bát']],
			['melon', ['dưa hấu', 'dưa lưới', 'dưa lê', 'dưa gang']],
			['cucumber', ['dưa', 'mướp', 'bầu', 'su su', 'đậu', 'đỗ']],
			['pumpkin', ['bí']],
			['rice', ['lúa']],
			['corn', ['ngô', 'bắp']],
			['banana', ['chuối']],
			['citrus', ['cam', 'quýt', 'quất', 'bưởi', 'chanh']],
			['mango', ['xoài', 'ổi', 'mít', 'nhãn', 'bơ', 'sầu riêng', 'hồng xiêm']],
			['coffee', ['cà phê', 'vải', 'táo', 'mận', 'chôm chôm']],
			['mushroom', ['nấm']],
			['flower', ['hoa', 'cúc', 'hồng']],
		],
	},
	LIVESTOCK: {
		fallback: 'chicken',
		words: [
			['duck', ['vịt', 'ngan']],
			['goose', ['ngỗng']],
			['pig', ['lợn', 'heo']],
			['cattle', ['bò', 'bê']],
			['buffalo', ['trâu', 'nghé']],
			['goat', ['dê', 'cừu']],
			['rabbit', ['thỏ']],
		],
	},
	AQUA: {
		fallback: 'fish',
		words: [
			['shrimp', ['tôm', 'tép']],
			['carp', ['chép']],
			['catfish', ['cá tra', 'cá trê', 'cá lăng', 'ba sa', 'basa']],
			['eel', ['lươn', 'chạch']],
			['crab', ['cua', 'ghẹ']],
			['snail', ['ốc']],
			['clam', ['ngao', 'nghêu', 'sò', 'hàu']],
			['frog', ['ếch']],
		],
	},
};

/** Which drawing stands for a crop or animal; the domain decides when the name is unknown. */
export function artKindOf(unit: { domain: string; speciesLabel: string } | null): ArtKind {
	const known = unit && artWords[unit.domain];
	if (!known) return 'leafy';
	const name = ` ${unit.speciesLabel.normalize('NFC').toLowerCase()} `;
	return (
		known.words.find(([, words]) => words.some((word) => name.includes(` ${word} `)))?.[0] ??
		known.fallback
	);
}

const oneOf = (kinds: readonly ArtKind[]) => (kind: ArtKind) => kinds.includes(kind);
export const isPlantArt = oneOf(plantArt);
export const isWaterArt = oneOf(waterArt);

export function activeUnitsOf(site: FarmProfileSite | null | undefined): FarmProfileUnit[] {
	return (site?.units ?? []).filter((unit) => unit.status === 'ACTIVE');
}

/** The place a link points at, else the one with the nearest work, else the first in use. */
export function pickSite(
	profile: FarmProfileResponse,
	wanted: { siteId?: string | null; unitId?: string | null; taskId?: string | null },
): FarmProfileSite | null {
	const { sites } = profile;
	const siteOfUnit = (unitId?: string | null) =>
		unitId
			? sites.find((site) => (site.units ?? []).some((unit) => unit.id === unitId))
			: undefined;
	const taskUnit = (taskId?: string | null) =>
		taskId ? profile.plan.tasks.find((task) => task.id === taskId)?.unitId : undefined;
	return (
		sites.find((site) => site.id === wanted.siteId) ??
		siteOfUnit(wanted.unitId) ??
		siteOfUnit(taskUnit(wanted.taskId)) ??
		siteOfUnit(profile.plan.tasks[0]?.unitId) ??
		sites.find((site) => activeUnitsOf(site).length > 0) ??
		sites[0] ??
		null
	);
}

/** Newest photo diagnosis of this crop; one taken without choosing a crop counts for its place. */
export function latestCaseOf(
	health: DiagnosisHealthView | undefined,
	unit: FarmProfileUnit,
): DiagnosisHealthCase | undefined {
	return health?.cases.find((item) =>
		item.unitId ? item.unitId === unit.id : item.siteId === unit.siteId,
	);
}

/** Photos only ever find problems, so this never says that a crop is healthy. */
export function healthStat(found: DiagnosisHealthCase | undefined): {
	label: string;
	tone: BadgeTone;
	sick: boolean;
} {
	const labels = copy.healthLabels;
	if (!found) return { label: labels.none, tone: 'neutral', sick: false };
	if (found.status === 'NEEDS_RETAKE') return { label: labels.retake, tone: 'warn', sick: false };
	if (found.status !== 'COMPLETED' || !found.primaryCandidate) {
		return { label: labels.unclear, tone: 'neutral', sick: false };
	}
	const severity = found.primaryCandidate.severity?.toUpperCase();
	if (severity === 'HIGH') return { label: labels.high, tone: 'danger', sick: true };
	if (severity === 'LOW') return { label: labels.low, tone: 'info', sick: false };
	return { label: labels.sick, tone: 'warn', sick: true };
}

export type NextStep = 'task-due' | 'rescan' | 'make-plan' | 'task-later' | null;

/** The one thing to do now: due work, then a disease to look at again, then planning. */
export function nextStepOf(input: {
	dueOn?: string;
	sick: boolean;
	canPlan: boolean;
	now?: Date;
}): NextStep {
	const { dueOn, sick, canPlan, now = new Date() } = input;
	if (dueOn && dueOn.slice(0, 10) <= vietnamDateKey(now)) return 'task-due';
	if (sick) return 'rescan';
	if (canPlan) return 'make-plan';
	return dueOn ? 'task-later' : null;
}

function dayKeyPlus(dateKey: string, days: number): string {
	return new Date(Date.parse(dateKey.slice(0, 10)) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Heading of the crop card: how old it is and how long until harvest. */
export function growthHeadline(
	unit: FarmProfileUnit,
	growth: FarmUnitGrowth | undefined,
	now = new Date(),
): { title: string; note: string } {
	const today = vietnamDateKey(now);
	const age = growth?.ageDays;
	const harvest = growth?.growth?.expectedHarvestDate;
	const left = harvest
		? Math.round((Date.parse(harvest.slice(0, 10)) - Date.parse(today)) / 86_400_000)
		: null;
	return {
		title:
			age === undefined || age < 0
				? unit.speciesLabel
				: age === 0
					? copy.startedToday(unit.speciesLabel)
					: copy.dayCount(unit.speciesLabel, age),
		note:
			age !== undefined && age < 0
				? productionProfileCopy.growth.notStarted(formatDateLabel(growth?.startDate))
				: left === null
					? ''
					: left > 0
						? copy.daysLeft(left)
						: copy.harvestNow,
	};
}

/** Stages with the day each one starts; `level` 0–4 picks how grown the drawing is. */
export function growthSteps(growth: FarmUnitGrowth) {
	const view = growth.growth;
	if (!view) return [];
	return view.stages.map((stage, index) => ({
		label: stage.label,
		level: view.stages.length > 1 ? Math.round((index * 4) / (view.stages.length - 1)) : 2,
		dateLabel:
			index === view.stageIndex
				? copy.today
				: formatDateLabel(dayKeyPlus(growth.startDate, stage.startDay)).slice(0, 5),
		state: index < view.stageIndex ? 'done' : index === view.stageIndex ? 'now' : 'later',
	}));
}

/** Diary of one place. Entries tied to no place stay visible everywhere. */
export function eventsOfSite(events: FarmRecordEvent[], site: FarmProfileSite | null) {
	if (!site) return events;
	const unitIds = new Set((site.units ?? []).map((unit) => unit.id));
	return events.filter((event) =>
		event.unitId ? unitIds.has(event.unitId) : !event.siteId || event.siteId === site.id,
	);
}

/** "Tuần này", "Tuần trước" or "Trước đó"; weeks start on Monday, Vietnam time. */
export function weekLabel(occurredAt: string, now = new Date()): string {
	const today = Date.parse(vietnamDateKey(now));
	const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * 86_400_000;
	const day = Date.parse(vietnamDateKey(new Date(occurredAt)));
	if (day >= monday) return copy.thisWeek;
	return day >= monday - 7 * 86_400_000 ? copy.lastWeek : copy.earlier;
}

/** The place a sideways swipe moves to; null when it was not a swipe or there is none that way. */
export function swipedSite(
	sites: FarmProfileSite[],
	currentId: string | undefined,
	moved: { x: number; y: number },
): FarmProfileSite | null {
	if (Math.abs(moved.x) < 50 || Math.abs(moved.x) < Math.abs(moved.y) * 2) return null;
	const index = sites.findIndex((site) => site.id === currentId);
	return index < 0 ? null : (sites[index + (moved.x < 0 ? 1 : -1)] ?? null);
}
