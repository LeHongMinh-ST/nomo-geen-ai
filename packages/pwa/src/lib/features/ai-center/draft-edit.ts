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
	type: 'Loại vườn',
	status: 'Trạng thái',
	purpose: 'Mục đích',
	provinceCode: 'Tỉnh/thành',
	communeCode: 'Xã/phường',
	soilType: 'Loại đất',
	waterSource: 'Nguồn nước',
	soilNotes: 'Ghi chú đất',
	baselineInputNote: 'Ghi chú vật tư nền',
	expectedStartAt: 'Bắt đầu dự kiến',
	areaM2: 'Diện tích (m²)',
	siteType: 'Loại khu vực',
	name: captureCopy.editor.siteName,
	note: captureCopy.editor.note,
	speciesId: captureCopy.editor.species,
	speciesLabel: captureCopy.editor.species,
	variety: 'Giống',
	plantingMethod: 'Phương thức',
	plantCount: 'Số gốc',
	startDate: 'Ngày bắt đầu',
	occurredAt: 'Thời điểm',
	eventType: captureCopy.editor.activity,
	productText: 'Vật tư',
	appliedAt: 'Thời điểm sử dụng',
	outputType: 'Loại nông sản',
	quantity: 'Số lượng',
	goals: 'Mục tiêu',
	sensitiveGroups: 'Nhóm cần chú ý',
	location: 'Địa bàn (tỉnh/xã)',
	householdLocation: 'Địa bàn (tỉnh/xã)',
	householdProfileUpdate: 'Nội dung cần sửa',
};

const HOUSEHOLD_GOAL_OPTIONS: CaptureChoice[] = [
	{ value: 'family_food', label: 'Tự cung tự cấp' },
	{ value: 'market_sale', label: 'Bán ra thị trường' },
	{ value: 'safe_produce', label: 'Sản xuất an toàn' },
	{ value: 'cost_saving', label: 'Tiết kiệm chi phí' },
];

const HOUSEHOLD_SENSITIVE_OPTIONS: CaptureChoice[] = [
	{ value: 'children', label: 'Trẻ nhỏ' },
	{ value: 'elderly', label: 'Người cao tuổi' },
	{ value: 'pregnant', label: 'Phụ nữ mang thai' },
];

const HOUSEHOLD_GOAL_LABELS: Record<string, string> = {
	family_food: 'Tự cung tự cấp',
	market_sale: 'Bán ra thị trường',
	safe_produce: 'Sản xuất an toàn',
	cost_saving: 'Tiết kiệm chi phí',
};

const HOUSEHOLD_SENSITIVE_LABELS: Record<string, string> = {
	children: 'Trẻ nhỏ',
	elderly: 'Người cao tuổi',
	pregnant: 'Phụ nữ mang thai',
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

const SITE_EDIT_KEYS = ['siteType', 'name', 'areaM2'];
const UNIT_EDIT_KEYS = [
	'speciesId',
	'startDate',
	'variety',
	'plantingMethod',
	'plantCount',
	'areaM2',
];

const ROOT_HIDDEN_KEYS: Record<string, true> = {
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
};

const SITE_TYPE_OPTIONS: CaptureChoice[] = [
	{ value: 'LUONG', label: 'Luống' },
	{ value: 'CHAU', label: 'Chậu' },
	{ value: 'GIAN', label: 'Giàn' },
	{ value: 'NHA_MANG', label: 'Nhà màng' },
	{ value: 'RUONG', label: 'Ruộng' },
	{ value: 'VUON', label: 'Vườn' },
];

const INPUT_EVENT_OPTIONS: CaptureChoice[] = [
	{ value: 'fertilizing', label: 'Bón phân' },
	{ value: 'pesticide_application', label: 'Phun thuốc' },
];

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
		return keys;
	}
	if (draft.entityType === 'SITE') return SITE_EDIT_KEYS.filter(has);
	if (draft.entityType === 'PRODUCTION_UNIT') return UNIT_EDIT_KEYS.filter(has);
	if (draft.entityType === 'FARM_PROFILE') return PROFILE_EDIT_KEYS.filter(has);
	if (draft.entityType === 'CARE_PLAN') return ['startDate'].filter(has);
	if (draft.entityType === 'EVENT_LOG') {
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
	if (key === 'sensitiveGroups') return HOUSEHOLD_SENSITIVE_OPTIONS;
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
			return [commune, province].filter(Boolean).join(', ');
		}
		if (key === 'goals' && Array.isArray(draft.payload.goals)) {
			return draft.payload.goals
				.map((item) => HOUSEHOLD_GOAL_LABELS[String(item)] ?? String(item))
				.join(', ');
		}
		if (key === 'sensitiveGroups' && Array.isArray(draft.payload.sensitiveGroups)) {
			return draft.payload.sensitiveGroups
				.map((item) => HOUSEHOLD_SENSITIVE_LABELS[String(item)] ?? String(item))
				.join(', ');
		}
	}
	const value = draft.payload[key];
	if (value === undefined || value === null) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number') return String(value);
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
					? 'Họ và tên'
					: (FIELD_LABELS[key] ?? key),
			value: fieldValue(draft, key),
			allowText: !(key === 'eventType' && options.length > 0),
			options,
		};
	});
}

/** Convert edited text back to the payload shape expected by each field. */
export function coerceDraftEditValue(path: string, value: string): unknown {
	const trimmed = value.trim();
	if (path === 'areaM2' || path === 'plantCount' || path === 'quantity') {
		const parsed = Number(trimmed.replace(',', '.'));
		return Number.isFinite(parsed) ? parsed : trimmed;
	}
	if (path === 'goals' || path === 'sensitiveGroups') {
		const labels = path === 'goals' ? HOUSEHOLD_GOAL_LABELS : HOUSEHOLD_SENSITIVE_LABELS;
		return trimmed
			.split(',')
			.map((item) => item.trim())
			.filter(Boolean)
			.map((item) => {
				const code = Object.entries(labels).find(
					([key, label]) =>
						key === item.toLowerCase() || label.toLowerCase() === item.toLowerCase(),
				);
				return code?.[0] ?? item.toLowerCase();
			});
	}
	return trimmed;
}
