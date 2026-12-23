import { resolveLocationLabel } from '#lib/features/home';
import { householdGoalLabel, sensitiveGroupLabel } from '#lib/kernel/household-profile';
import { captureCopy } from './constants';
import type {
	DraftDisplayLine,
	DraftDisplayRow,
	EntityDraft,
	EntityDraftBundleItem,
	FieldProvenance,
} from './types';

const ENTITY_LABELS = captureCopy.draftDisplay.entities;
const KEY_LABELS = captureCopy.draftDisplay.keys;

/** Backend payload fields that are internal plumbing, not user-facing rows. */
const HIDDEN_KEYS: Record<string, true> = {
	intent: true,
	localRef: true,
	siteRef: true,
	unitRef: true,
	body: true,
	catalogStatus: true,
	reuseSiteId: true,
	duplicateSiteId: true,
	siteChoice: true,
	rawText: true,
	area_precision: true,
	unit: true,
	tasks: true,
	contextSnapshot: true,
	templateId: true,
	templateVersion: true,
	templateCode: true,
	plantingSkipped: true,
	planned: true,
	baseVersion: true,
	targetId: true,
	shiftDays: true,
	wantedType: true,
	wantedUnitId: true,
	timePrecision: true,
	quantityUnit: true,
	quantityApprox: true,
	quantityUnknown: true,
	qualityUnknown: true,
	careTaskId: true,
	careTaskIds: true,
	careTaskOptions: true,
	careTaskChoice: true,
};

/** Already said by the row title or of no use to the farmer. */
const HARVEST_TITLE_KEYS: Record<string, true> = { eventType: true, outputType: true };

const LEAD_KEYS: Record<string, number> = { speciesLabel: 1, eventType: 1, unitLabel: 1, note: -1 };

/** Fields that mean a day; the stored hour is only a placeholder. */
const DAY_ONLY_KEYS: Record<string, true> = { startDate: true, expectedStartAt: true };

const DOMAIN_LABELS = captureCopy.draftDisplay.domains;
const METHOD_LABELS = captureCopy.draftDisplay.methods;
const SITE_TYPE_LABELS = captureCopy.draftDisplay.siteTypes;
const EVENT_LABELS = captureCopy.draftDisplay.events;
const PRECISION_LABELS = captureCopy.draftDisplay.precisions;

const VN_TIME = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Ho_Chi_Minh',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23',
});

/** The server sends UTC instants; the farmer reads Vietnam time. */
function toVnLocal(value: string): string {
	if (!/T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return value;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	const part = Object.fromEntries(VN_TIME.formatToParts(date).map((p) => [p.type, p.value]));
	return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

export function formatDate(raw: string, dayOnly = false): string {
	const local = toVnLocal(raw);
	const value = dayOnly ? local.slice(0, 10) : local;
	const dateOnly = value.slice(0, 10);
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
	if (!match) return value;
	return `${match[3]}/${match[2]}/${match[1]}${value.includes('T') ? ` ${value.slice(11, 16)}` : ''}`;
}

function readable(value: unknown): string {
	if (value === null || value === undefined || value === '')
		return captureCopy.draftDisplay.emptyValue;
	if (typeof value === 'boolean') {
		return value ? captureCopy.draftDisplay.yes : captureCopy.draftDisplay.no;
	}
	if (typeof value === 'number') return new Intl.NumberFormat('vi-VN').format(value);
	if (Array.isArray(value)) return value.map(readable).join(', ');
	if (typeof value === 'object') return JSON.stringify(value);
	const text = String(value);
	if (/^\d{4}-\d{2}-\d{2}/.test(text)) return formatDate(text);
	if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(text)) {
		return text.replace(/_/g, ' ').replace(/^./, (char) => char.toUpperCase());
	}
	return text;
}

export function formatSlotLabel(slotCode: string): string {
	return KEY_LABELS[slotCode] ?? readable(slotCode);
}

function formatFieldValue(key: string, value: unknown): string {
	if (key === 'goals' && Array.isArray(value)) {
		return value.map((item) => householdGoalLabel(String(item))).join(', ');
	}
	if (key === 'sensitiveGroups' && Array.isArray(value)) {
		return value.map((item) => sensitiveGroupLabel(String(item))).join(', ');
	}
	if (typeof value === 'string') {
		if (DAY_ONLY_KEYS[key] && /^\d{4}-\d{2}-\d{2}/.test(value)) return formatDate(value, true);
		if (key === 'provinceCode' && value.trim()) {
			return resolveLocationLabel(value, undefined);
		}
		if (key === 'communeCode' && value.trim()) {
			return resolveLocationLabel(undefined, value);
		}
		if (key === 'domain') return DOMAIN_LABELS[value] ?? readable(value);
		if (key === 'planting_method' || key === 'plantingMethod') {
			return METHOD_LABELS[value] ?? readable(value);
		}
		if (key === 'event_type' || key === 'eventType') return EVENT_LABELS[value] ?? readable(value);
		if (key === 'quality') return captureCopy.draftDisplay.qualities[value] ?? readable(value);
		if (key === 'purpose') return captureCopy.draftDisplay.purposes[value] ?? readable(value);
		if (key === 'status') {
			return captureCopy.draftDisplay.unitStatuses[value] ?? readable(value);
		}
		if (key === 'siteType') return SITE_TYPE_LABELS[value] ?? readable(value);
		if (key === 'area_precision' || key === 'time_precision') {
			return PRECISION_LABELS[value] ?? readable(value);
		}
	}
	return readable(value);
}

function entityLabel(item: EntityDraftBundleItem): string {
	if (item.payload.intent === 'reschedule_care_task') return captureCopy.draftDisplay.reschedule;
	if (item.payload.intent === 'record_harvest') return captureCopy.draftDisplay.harvest;
	if (
		item.entity_type === 'SITE' &&
		(item.payload.siteType === 'CHUONG' || item.payload.siteType === 'AO')
	) {
		return captureCopy.draftDisplay.livestockSite;
	}
	if (item.entity_type === 'PRODUCTION_UNIT') {
		const domain =
			typeof item.payload.domain === 'string'
				? item.payload.domain
				: item.payload.intent === 'create_crop_planting'
					? 'CROP'
					: '';
		return (
			DOMAIN_LABELS[domain] ?? ENTITY_LABELS[item.entity_type] ?? ENTITY_LABELS.PRODUCTION_UNIT
		);
	}
	return ENTITY_LABELS[item.entity_type] ?? item.entity_type;
}

function fieldKeyFromProvenancePath(path: string, bundleIndex: number): string | undefined {
	const prefix = `bundle[${bundleIndex}]`;
	if (!path.startsWith(prefix)) return undefined;
	const rest = path.slice(prefix.length).replace(/^\./, '');
	if (!rest) return undefined;
	const payload = rest.startsWith('payload.') ? rest.slice('payload.'.length) : rest;
	const key = payload.split('.')[0];
	return key || undefined;
}

function provenanceForField(
	provenance: FieldProvenance[],
	bundleIndex: number,
	key: string,
): FieldProvenance | undefined {
	// Backend correct-field appends a new provenance entry for the same path.
	// The latest entry wins so the badge reflects the most recent edit.
	const prefix = `bundle[${bundleIndex}]`;
	for (let index = provenance.length - 1; index >= 0; index -= 1) {
		const entry = provenance[index];
		if (!entry) continue;
		if (
			entry.path === `${prefix}.payload.${key}` ||
			entry.path === `${prefix}.${key}` ||
			entry.path === key
		) {
			return entry;
		}
	}
	return undefined;
}

/** "2 sào" next to the m² it became, so the farmer can check the conversion. */
function spokenUnit(raw: unknown): string {
	if (typeof raw !== 'string' || raw.length > 40) return '';
	return /\d\s*(?:sào|công|mẫu|ha|hecta|héc ta)(?!\p{L})/iu.test(raw) ? ` (${raw.trim()})` : '';
}

/**
 * A plan writes "Tưới nước" once per day. The card shows one entry for the run,
 * "Tưới nước (mỗi ngày đến 14/01)", in the place of its first day.
 */
export function collapseRepeats(tasks: unknown): Array<Record<string, unknown>> {
	if (!Array.isArray(tasks)) return [];
	const runs = new Map<string, Array<Record<string, unknown>>>();
	for (const task of tasks as Array<Record<string, unknown> | null>) {
		if (!task || typeof task !== 'object') continue;
		const key = `${String(task.stage ?? '')}|${String(task.title ?? '')}`;
		runs.set(key, [...(runs.get(key) ?? []), task]);
	}
	return [...runs.values()].map((run) => {
		const first = run[0] ?? {};
		const last = run.at(-1)?.dueDate;
		if (run.length < 2 || typeof last !== 'string') return first;
		const days = (Date.parse(last) - Date.parse(String(first.dueDate))) / 86_400_000;
		const every = Math.round(days / (run.length - 1));
		const until = formatDate(last, true).slice(0, 5);
		return {
			...first,
			title: `${String(first.title)} (${captureCopy.draftDisplay.planEvery(every)} đến ${until})`,
		};
	});
}

/** "Nảy mầm: 26/12 Tưới nước; 30/12 Kiểm tra nảy mầm": the plan by stage. */
function planStageLines(tasks: unknown): DraftDisplayLine[] {
	const stages = new Map<string, string[]>();
	for (const task of collapseRepeats(tasks)) {
		const stage = typeof task.stage === 'string' ? task.stage : captureCopy.draftDisplay.planTasks;
		const day = typeof task.dueDate === 'string' ? formatDate(task.dueDate, true).slice(0, 5) : '';
		stages.set(stage, [...(stages.get(stage) ?? []), `${day} ${String(task.title ?? '')}`.trim()]);
	}
	return [...stages].map(([label, items]) => {
		const value = items.join('; ');
		return { key: `stage-${label}`, label, value, text: `${label}: ${value}` };
	});
}

/** Care plans carry the unit id for saving; the card shows where, never the id. */
function carePlanPlace(item: EntityDraftBundleItem): string {
	const unit = item.payload.unit;
	if (unit && typeof unit === 'object' && !Array.isArray(unit)) {
		const siteName = (unit as Record<string, unknown>).siteName;
		if (typeof siteName === 'string' && siteName.trim()) return siteName.trim();
	}
	return typeof item.payload.unitLabel === 'string' ? item.payload.unitLabel.trim() : '';
}

export function formatDraftRows(
	draft: EntityDraft,
	options: { previous?: Record<string, unknown> | null } = {},
): DraftDisplayRow[] {
	const unitScaleDeferred = draft.bundle.some((item, index) => {
		if (item.entity_type !== 'PRODUCTION_UNIT') return false;
		return draft.field_provenance.some((entry) => {
			if (entry.status !== 'deferred' && entry.status !== 'unknown') return false;
			const key = fieldKeyFromProvenancePath(entry.path, index);
			return key === 'areaM2' || key === 'stockCount' || key === 'productionScale';
		});
	});
	return draft.bundle.map((item, bundleIndex) => {
		const lines: string[] = [];
		const fieldLines: DraftDisplayLine[] = [];
		const renderedKeys = new Set<string>();
		const approxArea =
			typeof item.payload.area_precision === 'string' && item.payload.area_precision === 'approx';
		const previous = item.entity_type === 'HOUSEHOLD_PROFILE' ? (options.previous ?? null) : null;
		// The main fact of each group reads first; the server keeps no key order.
		const entries = Object.entries(item.payload).sort(
			([left], [right]) => Number(LEAD_KEYS[right] ?? 0) - Number(LEAD_KEYS[left] ?? 0),
		);
		for (const [key, originalValue] of entries) {
			if (HIDDEN_KEYS[key]) continue;
			if (key === 'speciesId' && typeof item.payload.speciesLabel === 'string') continue;
			const carePlaceKey =
				item.entity_type === 'CARE_PLAN' && (key === 'unitId' || key === 'unitLabel');
			const place = carePlaceKey ? carePlanPlace(item) : '';
			if (carePlaceKey) {
				if (!place || renderedKeys.has('carePlanPlace')) continue;
				renderedKeys.add('carePlanPlace');
			} else if ((key === 'unitId' || key === 'siteId') && item.payload.unitLabel) {
				continue;
			}
			if (item.payload.intent === 'record_harvest' && HARVEST_TITLE_KEYS[key]) continue;
			// The row title already says "Cây trồng" / "Chăn nuôi".
			if (key === 'domain' && item.payload.intent === 'create_crop_planting') continue;
			renderedKeys.add(key);
			const value = carePlaceKey ? place : originalValue;
			const isHousehold = item.entity_type === 'HOUSEHOLD_PROFILE';
			const label = carePlaceKey
				? (KEY_LABELS.siteId ?? readable('siteId'))
				: key === 'displayName' && isHousehold
					? captureCopy.draftDisplay.householdName
					: (KEY_LABELS[key] ?? readable(key));
			const dayOnly =
				key === 'occurredAt' &&
				typeof value === 'string' &&
				typeof item.payload.timePrecision === 'string' &&
				item.payload.timePrecision !== 'EXACT';
			const formatted = dayOnly ? formatDate(value, true) : formatFieldValue(key, value);
			const isArea = key === 'area_m2' || key === 'areaM2';
			const suffix = isArea
				? ` m²`
				: key === 'quantity' && typeof item.payload.quantityUnit === 'string'
					? ` ${item.payload.quantityUnit}`
					: '';
			const provenance = provenanceForField(draft.field_provenance, bundleIndex, key);
			const statusPrefix =
				provenance?.status === 'approx' || (isArea && approxArea)
					? '~'
					: provenance?.status === 'deferred' || provenance?.status === 'unknown'
						? '?'
						: '';
			const spoken = isArea && typeof value === 'number' ? spokenUnit(provenance?.raw) : '';
			const display = `${statusPrefix}${formatted}${suffix}${spoken}`;
			const text = `${label}: ${display}`;
			let previousText: string | undefined;
			if (previous && Object.hasOwn(previous, key)) {
				const previousValue = formatFieldValue(key, previous[key]);
				const normalizedPrevious = previousValue || captureCopy.draftDisplay.emptyValue;
				if (normalizedPrevious !== (formatted || captureCopy.draftDisplay.emptyValue)) {
					previousText = captureCopy.draftDisplay.previous(normalizedPrevious);
				}
			}
			lines.push(text);
			fieldLines.push({
				key,
				label,
				value: display,
				text,
				...(previousText ? { previousText } : {}),
				provenance,
			});
		}
		if (item.entity_type === 'CARE_PLAN') {
			// Stage summary feeds read-aloud; the card shows the dated schedule preview.
			for (const line of planStageLines(item.payload.tasks)) lines.push(line.text);
		}
		if (item.entity_type === 'HOUSEHOLD_PROFILE') {
			const hasLocation = renderedKeys.has('provinceCode') || renderedKeys.has('communeCode');
			const deferred = new Map<string, FieldProvenance>();
			for (let index = draft.field_provenance.length - 1; index >= 0; index -= 1) {
				const entry = draft.field_provenance[index];
				if (!entry) continue;
				if (entry.status !== 'deferred' && entry.status !== 'unknown') continue;
				const key = fieldKeyFromProvenancePath(entry.path, bundleIndex);
				if (!key) continue;
				const canonical =
					key === 'provinceCode' || key === 'communeCode' || key === 'householdLocation'
						? 'householdLocation'
						: key;
				if (canonical === 'householdLocation' && hasLocation && key !== 'householdLocation') {
					continue;
				}
				if (renderedKeys.has(canonical) || deferred.has(canonical)) continue;
				deferred.set(canonical, entry);
			}
			for (const [key, entry] of deferred) {
				if (key === 'householdLocation' && hasLocation) continue;
				const label = KEY_LABELS[key] ?? readable(key);
				const text = `${label}: ?`;
				lines.push(text);
				fieldLines.push({ key, label, value: '?', text, provenance: entry });
			}
		} else if (item.entity_type === 'PRODUCTION_UNIT') {
			const deferred = new Map<string, FieldProvenance>();
			for (let index = draft.field_provenance.length - 1; index >= 0; index -= 1) {
				const entry = draft.field_provenance[index];
				if (!entry) continue;
				if (entry.status !== 'deferred' && entry.status !== 'unknown') continue;
				const key = fieldKeyFromProvenancePath(entry.path, bundleIndex);
				if (!key || HIDDEN_KEYS[key]) continue;
				const canonical =
					key === 'areaM2' || key === 'stockCount' || key === 'productionScale'
						? 'productionScale'
						: key;
				if (renderedKeys.has(canonical) || deferred.has(canonical)) continue;
				deferred.set(canonical, entry);
			}
			for (const [key, entry] of deferred) {
				const label = KEY_LABELS[key] ?? readable(key);
				const text = `${label}: ?`;
				lines.push(text);
				fieldLines.push({ key, label, value: '?', text, provenance: entry });
			}
		} else if (item.entity_type === 'SITE') {
			if (
				item.payload.intent === 'create_crop_planting' &&
				!unitScaleDeferred &&
				!renderedKeys.has('areaM2') &&
				!renderedKeys.has('area_m2') &&
				draft.missing_recommended?.some((slot) => slot === 'area_m2' || slot === 'areaM2')
			) {
				const label = KEY_LABELS.areaM2 ?? 'areaM2';
				const value = captureCopy.draftDisplay.notProvided;
				lines.push(`${label}: ${value}`);
				fieldLines.push({ key: 'areaM2', label, value, text: `${label}: ${value}` });
				renderedKeys.add('areaM2');
			}
			for (let index = draft.field_provenance.length - 1; index >= 0; index -= 1) {
				const entry = draft.field_provenance[index];
				if (!entry) continue;
				if (entry.status !== 'deferred' && entry.status !== 'unknown') continue;
				const key = fieldKeyFromProvenancePath(entry.path, bundleIndex);
				if (!key || HIDDEN_KEYS[key]) continue;
				if ((key === 'areaM2' || key === 'productionScale') && unitScaleDeferred) continue;
				if (renderedKeys.has(key)) continue;
				const label = KEY_LABELS[key] ?? readable(key);
				const text = `${label}: ?`;
				lines.push(text);
				fieldLines.push({ key, label, value: '?', text, provenance: entry });
			}
		}
		if (lines.length === 0) {
			lines.push(captureCopy.draftDisplay.emptyRow);
			fieldLines.push({
				key: 'empty',
				label: '',
				value: captureCopy.draftDisplay.emptyRow,
				text: captureCopy.draftDisplay.emptyRow,
			});
		}

		const provenance = draft.field_provenance.filter(
			(entry) =>
				entry.path === `bundle[${bundleIndex}]` || entry.path.startsWith(`bundle[${bundleIndex}].`),
		);

		return {
			key: `${item.entity_type}-${bundleIndex}`,
			bundleIndex,
			entityType: item.entity_type,
			entityLabel: entityLabel(item),
			lines,
			fieldLines,
			provenance,
		};
	});
}

/** Whole card as one spoken text. */
export function draftSpeechText(rows: DraftDisplayRow[]): string {
	return speakable(rows.map((row) => [row.entityLabel, ...row.lines].join('. ')).join('. '));
}

/** Symbols a voice cannot read become words. */
export function speakable(text: string): string {
	return text.replace(/: \?/g, ': chưa rõ').replace(/~\s*/g, 'khoảng ').replace(/m²/g, 'mét vuông');
}
