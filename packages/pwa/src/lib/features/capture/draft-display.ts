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
	rawText: true,
	area_precision: true,
	unit: true,
	tasks: true,
	contextSnapshot: true,
	templateId: true,
	templateVersion: true,
	templateCode: true,
	plantingSkipped: true,
	baseVersion: true,
	targetId: true,
};

const DOMAIN_LABELS = captureCopy.draftDisplay.domains;
const METHOD_LABELS = captureCopy.draftDisplay.methods;
const SITE_TYPE_LABELS = captureCopy.draftDisplay.siteTypes;
const EVENT_LABELS = captureCopy.draftDisplay.events;
const PRECISION_LABELS = captureCopy.draftDisplay.precisions;

function formatDate(value: string): string {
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
		if (key === 'siteType') return SITE_TYPE_LABELS[value] ?? readable(value);
		if (key === 'area_precision' || key === 'time_precision') {
			return PRECISION_LABELS[value] ?? readable(value);
		}
	}
	return readable(value);
}

function entityLabel(item: EntityDraftBundleItem): string {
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
		for (const [key, value] of Object.entries(item.payload)) {
			if (HIDDEN_KEYS[key]) continue;
			if (key === 'speciesId' && typeof item.payload.speciesLabel === 'string') continue;
			renderedKeys.add(key);
			const isHousehold = item.entity_type === 'HOUSEHOLD_PROFILE';
			const label =
				key === 'displayName' && isHousehold
					? captureCopy.draftDisplay.householdName
					: (KEY_LABELS[key] ?? readable(key));
			const formatted = formatFieldValue(key, value);
			const isArea = key === 'area_m2' || key === 'areaM2';
			const suffix = isArea ? ` m²` : '';
			const provenance = provenanceForField(draft.field_provenance, bundleIndex, key);
			const statusPrefix =
				provenance?.status === 'approx' || (isArea && approxArea)
					? '~'
					: provenance?.status === 'deferred' || provenance?.status === 'unknown'
						? '?'
						: '';
			const text = `${label}: ${statusPrefix}${formatted}${suffix}`;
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
				text,
				...(previousText ? { previousText } : {}),
				provenance,
			});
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
				fieldLines.push({ key, label, text, provenance: entry });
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
				fieldLines.push({ key, label, text, provenance: entry });
			}
		} else if (item.entity_type === 'SITE') {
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
				fieldLines.push({ key, label, text, provenance: entry });
			}
		}
		if (lines.length === 0) {
			lines.push(captureCopy.draftDisplay.emptyRow);
			fieldLines.push({ key: 'empty', label: '', text: captureCopy.draftDisplay.emptyRow });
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
