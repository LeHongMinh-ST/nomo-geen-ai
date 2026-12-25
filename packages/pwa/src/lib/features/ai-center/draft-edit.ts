import { type CaptureChoice, captureCopy, formatDate } from '#lib/features/capture';
import { resolveLocationLabel } from '#lib/features/home';
import type { CaptureDraft, CaptureSessionResponse } from '#lib/kernel/api';
import {
	HOUSEHOLD_GOAL_OPTIONS,
	householdGoalLabel,
	resolveHouseholdGoalInput,
	resolveSensitiveGroupInput,
	SENSITIVE_GROUP_OPTIONS,
	sensitiveGroupLabel,
} from '#lib/kernel/household-profile';
import { parseVietnameseNumber, toNumberInput } from '#lib/utils/number';
import { aiCenterCopy } from './ai-center-constants';

export interface DraftEditTarget {
	draftId: string;
	path: string;
	fieldLabel: string;
	value: string;
	allowText: boolean;
	options: CaptureChoice[];
}

const FIELD_LABELS: Record<string, string> = {
	...aiCenterCopy.draftEdit.fields,
	name: captureCopy.editor.siteName,
	note: captureCopy.editor.note,
	speciesId: captureCopy.editor.species,
	speciesLabel: captureCopy.editor.species,
	eventType: captureCopy.editor.activity,
};

const PROFILE_EDIT_KEYS = [
	'displayName',
	'areaM2',
	'purpose',
	'soilType',
	'waterSource',
	'soilNotes',
	'baselineInputNote',
	'expectedStartAt',
	'provinceCode',
	'communeCode',
];

const PROFILE_ADDABLE_KEYS: Record<string, true> = {
	areaM2: true,
	purpose: true,
	soilType: true,
	waterSource: true,
	baselineInputNote: true,
	expectedStartAt: true,
};

const SITE_EDIT_KEYS = ['siteType', 'name', 'areaM2'];
const UNIT_EDIT_KEYS = [
	'speciesId',
	'startDate',
	'variety',
	'plantingMethod',
	'plantCount',
	'stockCount',
	'areaM2',
];

const DATE_KEYS: Record<string, true> = { startDate: true, expectedStartAt: true };

const ROOT_HIDDEN_KEYS: Record<string, true> = {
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
};

const SITE_TYPE_OPTIONS: CaptureChoice[] = aiCenterCopy.draftEdit.siteTypes.map((option) => ({
	...option,
}));

const INPUT_EVENT_OPTIONS: CaptureChoice[] = aiCenterCopy.draftEdit.inputEvents.map((option) => ({
	...option,
}));

function keysForDraft(draft: CaptureDraft): string[] {
	const payload = draft.payload;
	const has = (key: string) =>
		key === 'speciesId'
			? Object.hasOwn(payload, 'speciesId') || Object.hasOwn(payload, 'speciesLabel')
			: Object.hasOwn(payload, key);
	const intent = typeof payload.intent === 'string' ? payload.intent : '';
	if (draft.entityType === 'HOUSEHOLD_PROFILE') {
		const keys: string[] = [];
		if (Object.hasOwn(payload, 'displayName')) keys.push('displayName');
		if (Object.hasOwn(payload, 'provinceCode') || Object.hasOwn(payload, 'communeCode')) {
			keys.push('location');
		}
		if (Object.hasOwn(payload, 'goals')) keys.push('goals');
		if (Object.hasOwn(payload, 'sensitiveGroups')) keys.push('sensitiveGroups');
		for (const key of ['displayName', 'goals', 'sensitiveGroups']) {
			if (!keys.includes(key)) keys.push(key);
		}
		return keys;
	}
	// Area is usually not spoken, so it must be addable on a new site.
	if (draft.entityType === 'SITE') {
		return SITE_EDIT_KEYS.filter((key) => key === 'areaM2' || has(key));
	}
	if (draft.entityType === 'PRODUCTION_UNIT') return UNIT_EDIT_KEYS.filter(has);
	if (draft.entityType === 'FARM_PROFILE') {
		// A garden being declared can be completed here, not only corrected.
		return PROFILE_EDIT_KEYS.filter(
			(key) => has(key) || (intent === 'declare_farm_profile' && PROFILE_ADDABLE_KEYS[key]),
		);
	}
	if (intent === 'reschedule_care_task') return ['dueDate', 'dueTime'].filter(has);
	if (draft.entityType === 'CARE_PLAN') return ['startDate'].filter(has);
	if (draft.entityType === 'EVENT_LOG') {
		if (intent === 'record_harvest') {
			// Quality and purpose are often not said, so they can be added here.
			return ['quantity', 'quality', 'purpose', 'occurredAt', 'note'];
		}
		if (intent === 'log_care_event') return ['eventType', 'occurredAt', 'note'].filter(has);
		if (intent === 'record_input_application') {
			return [
				'eventType',
				'productText',
				'appliedAt',
				'occurredAt',
				'outputType',
				'quantity',
				'note',
			].filter(has);
		}
		return ['occurredAt', 'note'].filter(has);
	}
	return Object.keys(payload).filter((key) => !ROOT_HIDDEN_KEYS[key]);
}

function optionsForDraft(draft: CaptureDraft, key: string): CaptureChoice[] {
	if (key === 'siteType') return SITE_TYPE_OPTIONS;
	if (key === 'goals') return HOUSEHOLD_GOAL_OPTIONS;
	if (key === 'sensitiveGroups') return SENSITIVE_GROUP_OPTIONS;
	if (draft.payload.intent === 'record_harvest') {
		const { qualities, purposes } = captureCopy.draftDisplay;
		const labels = key === 'quality' ? qualities : key === 'purpose' ? purposes : {};
		return Object.entries(labels).map(([value, label]) => ({ value, label }));
	}
	if (key !== 'eventType') return [];
	if (draft.payload.intent === 'log_care_event') {
		return captureCopy.editor.careOptions.map((option) => ({
			value: option.value,
			label: option.label,
		}));
	}
	if (draft.payload.intent === 'record_input_application') return INPUT_EVENT_OPTIONS;
	return [];
}

function fieldValue(draft: CaptureDraft, key: string): string {
	if (key === 'speciesId' && typeof draft.payload.speciesLabel === 'string') {
		return draft.payload.speciesLabel;
	}
	if (draft.entityType === 'HOUSEHOLD_PROFILE') {
		if (key === 'location') {
			const commune =
				typeof draft.payload.communeCode === 'string' ? draft.payload.communeCode : '';
			const province =
				typeof draft.payload.provinceCode === 'string' ? draft.payload.provinceCode : '';
			if (!commune && !province) return '';
			return resolveLocationLabel(province || undefined, commune || undefined);
		}
		if (key === 'goals' && Array.isArray(draft.payload.goals)) {
			return draft.payload.goals.map((item) => householdGoalLabel(String(item))).join(', ');
		}
		if (key === 'sensitiveGroups' && Array.isArray(draft.payload.sensitiveGroups)) {
			return draft.payload.sensitiveGroups
				.map((item) => sensitiveGroupLabel(String(item)))
				.join(', ');
		}
	}
	const value = draft.payload[key];
	if (value === undefined || value === null) return '';
	if (key === 'siteType') {
		return SITE_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? String(value);
	}
	if (draft.payload.intent === 'record_harvest') {
		const label = optionsForDraft(draft, key).find((option) => option.value === value)?.label;
		if (label) return label;
	}
	if (DATE_KEYS[key] && typeof value === 'string') return formatDate(value, true);
	if (typeof value === 'string') {
		return key === 'dueDate' ? value.split('-').reverse().join('/') : value;
	}
	if (typeof value === 'number') return toNumberInput(value);
	return '';
}

export function buildDraftEditTargets(
	session: CaptureSessionResponse | null,
	bundleIndex: number,
): DraftEditTarget[] {
	const draft = session?.drafts[bundleIndex];
	if (!draft) return [];
	return keysForDraft(draft).map((key) => {
		const options = optionsForDraft(draft, key);
		return {
			draftId: draft.draftId,
			path: key,
			fieldLabel:
				key === 'displayName' && draft.entityType === 'HOUSEHOLD_PROFILE'
					? aiCenterCopy.draftEdit.householdName
					: (FIELD_LABELS[key] ?? 'Thông tin khác'),
			value: fieldValue(draft, key),
			allowText: !(
				options.length > 0 &&
				(key === 'eventType' || draft.payload.intent === 'record_harvest')
			),
			options,
		};
	});
}

/** Convert edited text back to the payload shape expected by each field. */
export function coerceDraftEditValue(path: string, value: string): unknown {
	const trimmed = value.trim();
	if (path === 'areaM2' || path === 'plantCount' || path === 'stockCount' || path === 'quantity') {
		const parsed = parseVietnameseNumber(trimmed);
		return Number.isFinite(parsed) ? parsed : trimmed;
	}
	if (DATE_KEYS[path]) {
		const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
		return match
			? `${match[3]}-${match[2]?.padStart(2, '0')}-${match[1]?.padStart(2, '0')}`
			: trimmed;
	}
	if (path === 'goals' || path === 'sensitiveGroups') {
		const resolve = path === 'goals' ? resolveHouseholdGoalInput : resolveSensitiveGroupInput;
		return trimmed
			.split(',')
			.map((item) => item.trim())
			.filter(Boolean)
			.map((item) => resolve(item) ?? item.toLowerCase());
	}

	return trimmed;
}
