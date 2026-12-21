import { resolveLocationLabel } from '#lib/features/home';
import { householdGoalLabel, sensitiveGroupLabel } from '#lib/kernel/household-profile';
import type {
	DraftDisplayLine,
	DraftDisplayRow,
	EntityDraft,
	EntityDraftBundleItem,
	FieldProvenance,
} from './types';

const ENTITY_LABELS: Record<string, string> = {
	FARM: 'Trang trại',
	FARM_PROFILE: 'Hồ sơ vườn',
	HOUSEHOLD_PROFILE: 'Hồ sơ hộ',
	SITE: 'Khu vực',
	PRODUCTION_UNIT: 'Cây trồng / đàn / ao',
	EVENT_LOG: 'Nhật ký',
	REMINDER: 'Nhắc việc',
	HARVEST: 'Thu hoạch',
	CARE_PLAN: 'Kế hoạch chăm sóc',
};

const KEY_LABELS: Record<string, string> = {
	name: 'Tên',
	displayName: 'Tên vườn',
	goals: 'Mục tiêu',
	sensitiveGroups: 'Nhóm cần chú ý',
	householdLocation: 'Địa bàn',
	type: 'Loại',
	siteType: 'Loại khu vực',
	area_m2: 'Diện tích',
	areaM2: 'Diện tích',
	area_precision: 'Độ chính xác',
	productionScale: 'Quy mô',
	plant_count: 'Số gốc',
	plantCount: 'Số gốc',
	stockCount: 'Số con',
	headCount: 'Số lượng',
	domain: 'Lĩnh vực',
	species_id: 'Loài',
	speciesId: 'Loài',
	speciesLabel: 'Loài',
	variety: 'Giống',
	start_date: 'Ngày bắt đầu',
	startDate: 'Ngày bắt đầu',
	planting_method: 'Phương thức',
	plantingMethod: 'Phương thức',
	event_type: 'Sự kiện',
	eventType: 'Sự kiện',
	occurredAt: 'Thời điểm',
	unitId: 'Cây trồng',
	siteId: 'Khu vực',
	date: 'Ngày',
	time_precision: 'Độ chính xác thời gian',
	count: 'Số lượng',
	purpose: 'Mục đích',
	soilType: 'Loại đất',
	soilNotes: 'Ghi chú đất',
	waterSource: 'Nguồn nước',
	baselineInputNote: 'Ghi chú vật tư nền',
	expectedStartAt: 'Bắt đầu dự kiến',
	provinceCode: 'Tỉnh/thành',
	communeCode: 'Xã/phường',
	product_id: 'Vật tư',
	dose: 'Liều',
	unit: 'Đơn vị',
	title: 'Tên việc',
	due_date: 'Ngày nhắc',
	due_time: 'Giờ nhắc',
	note: 'Ghi chú',
	quantity: 'Sản lượng',
	quality: 'Chất lượng',
};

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

const DOMAIN_LABELS: Record<string, string> = {
	CROP: 'Cây trồng',
	LIVESTOCK: 'Chăn nuôi',
	AQUA: 'Thủy sản',
};

const METHOD_LABELS: Record<string, string> = {
	sowing: 'Gieo hạt',
	transplant: 'Trồng cây con',
	seedling: 'Trồng cây con',
};

const SITE_TYPE_LABELS: Record<string, string> = {
	LUONG: 'Luống',
	CHAU: 'Chậu',
	GIAN: 'Giàn',
	NHA_MANG: 'Nhà màng',
	RUONG: 'Ruộng',
};

const EVENT_LABELS: Record<string, string> = {
	planting: 'Trồng',
	watering: 'Tưới',
	weeding: 'Làm cỏ',
	pruning: 'Tỉa cành/lá',
	manual_pest_removal: 'Bắt sâu thủ công',
	observation: 'Quan sát',
	fertilizing: 'Bón phân',
	spraying: 'Phun thuốc',
	harvest: 'Thu hoạch',
	feeding: 'Cho ăn',
	egg_collection: 'Thu trứng',
};

const PRECISION_LABELS: Record<string, string> = {
	day: 'Theo ngày',
	time: 'Theo giờ',
	approx: 'Ước tính',
};

function formatDate(value: string): string {
	const dateOnly = value.slice(0, 10);
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
	if (!match) return value;
	return `${match[3]}/${match[2]}/${match[1]}${value.includes('T') ? ` ${value.slice(11, 16)}` : ''}`;
}

function readable(value: unknown): string {
	if (value === null || value === undefined || value === '') return '—';
	if (typeof value === 'boolean') return value ? 'Có' : 'Không';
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
		return DOMAIN_LABELS[domain] ?? ENTITY_LABELS[item.entity_type] ?? 'Cây trồng / đàn / ao';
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
				key === 'displayName' && isHousehold ? 'Họ và tên' : (KEY_LABELS[key] ?? readable(key));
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
				const normalizedPrevious = previousValue || '—';
				if (normalizedPrevious !== (formatted || '—')) {
					previousText = `Cũ: ${normalizedPrevious}`;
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
			lines.push('Chưa có thông tin');
			fieldLines.push({ key: 'empty', label: '', text: 'Chưa có thông tin' });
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
