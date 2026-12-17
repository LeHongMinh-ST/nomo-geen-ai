import type { DraftDisplayRow, EntityDraft, EntityDraftBundleItem } from './types';

const ENTITY_LABELS: Record<string, string> = {
	FARM: 'Trang trại',
	SITE: 'Khu vực',
	PRODUCTION_UNIT: 'Cây trồng / đàn / ao',
	EVENT_LOG: 'Nhật ký',
	REMINDER: 'Nhắc việc',
	HARVEST: 'Thu hoạch',
};

const KEY_LABELS: Record<string, string> = {
	name: 'Tên',
	type: 'Loại',
	area_m2: 'Diện tích',
	area_precision: 'Độ chính xác',
	plant_count: 'Số gốc',
	domain: 'Lĩnh vực',
	species_id: 'Loài',
	variety: 'Giống',
	start_date: 'Ngày bắt đầu',
	planting_method: 'Phương thức',
	event_type: 'Sự kiện',
	date: 'Ngày',
	time_precision: 'Độ chính xác thời gian',
	count: 'Số lượng',
	purpose: 'Mục đích',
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

const EVENT_LABELS: Record<string, string> = {
	planting: 'Trồng',
	watering: 'Tưới',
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
	if (typeof value === 'string') {
		if (key === 'domain') return DOMAIN_LABELS[value] ?? readable(value);
		if (key === 'planting_method') return METHOD_LABELS[value] ?? readable(value);
		if (key === 'event_type') return EVENT_LABELS[value] ?? readable(value);
		if (key === 'area_precision' || key === 'time_precision') {
			return PRECISION_LABELS[value] ?? readable(value);
		}
	}
	return readable(value);
}

function entityLabel(item: EntityDraftBundleItem): string {
	if (item.entity_type === 'PRODUCTION_UNIT') {
		const domain = typeof item.payload.domain === 'string' ? item.payload.domain : '';
		return DOMAIN_LABELS[domain] ?? ENTITY_LABELS[item.entity_type] ?? 'Cây trồng / đàn / ao';
	}
	return ENTITY_LABELS[item.entity_type] ?? item.entity_type;
}

export function formatDraftRows(draft: EntityDraft): DraftDisplayRow[] {
	return draft.bundle.map((item, bundleIndex) => {
		const lines: string[] = [];
		const approxArea =
			typeof item.payload.area_precision === 'string' && item.payload.area_precision === 'approx';
		for (const [key, value] of Object.entries(item.payload)) {
			if (key === 'area_precision') continue;
			const label = KEY_LABELS[key] ?? key;
			const formatted = formatFieldValue(key, value);
			const suffix = key === 'area_m2' ? ` m²` : '';
			const prefix = key === 'area_m2' && approxArea ? '~' : '';
			lines.push(`${label}: ${prefix}${formatted}${suffix}`);
		}
		if (lines.length === 0) lines.push('Chưa có thông tin');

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
			provenance,
		};
	});
}
