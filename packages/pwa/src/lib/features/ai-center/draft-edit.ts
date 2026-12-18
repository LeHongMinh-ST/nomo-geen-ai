import { type CaptureChoice, captureCopy } from '#lib/features/capture';
import type { CaptureDraft, CaptureSessionResponse } from '#lib/kernel/api';

export interface DraftEditTarget {
	draftId: string;
	path: string;
	fieldLabel: string;
	value: string;
	allowText: boolean;
	options: CaptureChoice[];
}

const FIELD_LABELS: Record<string, string> = {
	displayName: 'Tên vườn',
	purpose: 'Mục đích',
	soilType: 'Loại đất',
	waterSource: 'Nguồn nước',
	soilNotes: 'Ghi chú đất',
	baselineInputNote: 'Ghi chú vật tư nền',
	expectedStartAt: 'Bắt đầu dự kiến',
	areaM2: 'Diện tích (m²)',
	startDate: 'Ngày bắt đầu',
	name: captureCopy.editor.siteName,
	note: captureCopy.editor.note,
};

const PROFILE_EDIT_KEYS = [
	'displayName',
	'purpose',
	'soilType',
	'waterSource',
	'areaM2',
	'expectedStartAt',
];

function targetForDraft(draft: CaptureDraft): DraftEditTarget | null {
	const payload = draft.payload;
	const fieldText = (key: string) => {
		const value = payload[key];
		return value === undefined || value === null ? '' : String(value);
	};
	const build = (
		path: string,
		fieldLabel: string,
		allowText = true,
		options: CaptureChoice[] = [],
	) => ({
		draftId: draft.draftId,
		path,
		fieldLabel,
		value: fieldText(path),
		allowText,
		options,
	});
	if (draft.entityType === 'PRODUCTION_UNIT') {
		return {
			...build('speciesId', captureCopy.editor.species),
			value: String(payload.speciesLabel ?? payload.speciesId ?? ''),
		};
	}
	if (draft.entityType === 'SITE') {
		return build('name', captureCopy.editor.siteName);
	}
	if (draft.entityType === 'FARM_PROFILE') {
		const key =
			PROFILE_EDIT_KEYS.find((candidate) => {
				const value = payload[candidate];
				return value !== undefined && value !== null && String(value).trim().length > 0;
			}) ?? 'displayName';
		return build(key, FIELD_LABELS[key] ?? key);
	}
	if (draft.entityType === 'CARE_PLAN') {
		return build('startDate', FIELD_LABELS.startDate ?? 'Ngày bắt đầu');
	}
	if (payload.intent === 'log_care_event') {
		return build(
			'eventType',
			captureCopy.editor.activity,
			false,
			captureCopy.editor.careOptions.map((option) => ({
				value: option.value,
				label: option.label,
			})),
		);
	}
	return build('note', captureCopy.editor.note);
}

export function buildDraftEditTarget(
	session: CaptureSessionResponse | null,
	bundleIndex: number,
): DraftEditTarget | null {
	const draft = session?.drafts[bundleIndex];
	if (!draft) return null;
	return targetForDraft(draft);
}

/** Convert edited text back to the payload shape expected by each field. */
export function coerceDraftEditValue(path: string, value: string): unknown {
	const trimmed = value.trim();
	if (path === 'areaM2') {
		const parsed = Number(trimmed.replace(',', '.'));
		return Number.isFinite(parsed) ? parsed : trimmed;
	}
	return trimmed;
}
