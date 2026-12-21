import type { NotificationEntry } from '#lib/features/notifications';
import type {
	CompleteSummaryItem,
	CompleteTaskItem,
	ProductionTypeOption,
	SpeciesOption,
} from '#lib/features/onboarding';
import { defaultSpeciesOptions, productionTypeOptions } from '#lib/features/onboarding';
import type { HouseholdMember, NotificationPreferences } from '#lib/features/profile';
import type { SyncQueueEntry } from '#lib/features/pwa';
import { SENSITIVE_GROUP_CODES } from '#lib/kernel/household-profile';

export const provinceOptions = [
	{ value: 'ha_noi', label: 'Hà Nội' },
	{ value: 'bac_ninh', label: 'Bắc Ninh' },
	{ value: 'hung_yen', label: 'Hưng Yên' },
];

export const communeOptions: Record<string, { value: string; label: string }[]> = {
	ha_noi: [
		{ value: 'uy_no', label: 'Xã Uy Nỗ' },
		{ value: 'dong_anh', label: 'Xã Đông Anh' },
		{ value: 'xuan_ninh', label: 'Xã Xuân Ninh' },
	],
	bac_ninh: [{ value: 'tu_son', label: 'Phường Từ Sơn' }],
	hung_yen: [{ value: 'van_lam', label: 'Xã Văn Lâm' }],
};

export const productionOptions: readonly ProductionTypeOption[] = productionTypeOptions;
export const speciesOptions: SpeciesOption[] = defaultSpeciesOptions;

export const completeSummarySample: CompleteSummaryItem[] = [
	{ label: 'Loại cây', value: '1' },
	{ label: 'Đàn vật nuôi', value: '1' },
	{ label: 'Ao cá', value: '0' },
];

export const completeTasksSample: CompleteTaskItem[] = [
	{ id: 'task-1', label: 'Tưới cải ngọt luống 1', timeLabel: '16/12/2026 17:00', icon: 'tuoi' },
	{ id: 'task-2', label: 'Cho gà ăn 3 kg cám', timeLabel: '17/12/2026 07:00', icon: 'thuc-an' },
	{
		id: 'task-3',
		label: 'Nhỏ vắc-xin Newcastle cho gà',
		timeLabel: '18/12/2026 07:30',
		icon: 'tiem-phong',
	},
];

export const sampleMembers: HouseholdMember[] = [
	{
		id: 'member-1',
		name: 'Nguyễn Thị Lan',
		relation: 'Chủ hộ',
		role: 'owner',
		birthYear: '1968',
		sensitiveGroups: [SENSITIVE_GROUP_CODES.elderly],
		phoneMasked: '0912 *** 678',
	},
	{
		id: 'member-2',
		name: 'Bé Na',
		relation: 'Con',
		role: 'member',
		birthYear: '2024',
		sensitiveGroups: [SENSITIVE_GROUP_CODES.children],
	},
	{
		id: 'member-3',
		name: 'Nguyễn Văn Hùng',
		relation: 'Anh/Chị/Em',
		role: 'member',
		birthYear: '1990',
		sensitiveGroups: [],
	},
];

export const samplePreferences: NotificationPreferences = {
	enabled: true,
	weather: true,
	schedule: true,
	safety: true,
	community: false,
	aiResults: true,
};

export const sampleNotifications: NotificationEntry[] = [
	{
		id: 'noti-1',
		category: 'reminder',
		icon: 'lich',
		title: 'Tưới cải ngọt lúc 17:00',
		body: 'Luống 6 vừa khô mặt, tưới khoảng 15 phút.',
		timeLabel: 'Hôm nay 06:30',
		unread: true,
		caseId: null,
	},
	{
		id: 'noti-2',
		category: 'weather',
		icon: 'mua',
		title: 'Mưa lớn chiều nay 80%',
		body: 'Hoãn phun thuốc và khơi rãnh thoát nước cho ao.',
		timeLabel: 'Hôm nay 07:00',
		unread: true,
		caseId: null,
	},
	{
		id: 'noti-3',
		category: 'qa',
		icon: 'chat',
		title: 'Chuyên gia đã trả lời câu hỏi về sâu tơ',
		body: 'Xem hướng dẫn canh tác và sinh học ưu tiên.',
		timeLabel: 'Hôm qua',
		unread: false,
		caseId: null,
	},
];

export const sampleDigestItems = [
	{
		id: 'digest-1',
		title: 'Bắp cải luống 6 đã hết thời gian cách ly',
		detail: 'Có thể thu hoạch cho người lớn từ 07:30.',
		timeLabel: '07:30',
		icon: 'an-toan' as const,
		tone: 'safe' as const,
	},
	{
		id: 'digest-2',
		title: 'Mưa lớn chiều nay 80%',
		detail: 'Khơi rãnh ao và hoãn phun thuốc.',
		timeLabel: '13:00',
		icon: 'mua' as const,
		tone: 'warn' as const,
	},
];

export const sampleSyncQueue: SyncQueueEntry[] = [
	{
		id: 'sync-1',
		title: 'Ghi âm: Sáng nay cho gà ăn 3 kg cám',
		subtitle: 'Chờ mạng để chuyển lời',
		kind: 'voice',
		status: 'pending',
		updatedAtLabel: 'Hôm nay 07:10',
	},
	{
		id: 'sync-2',
		title: 'Nhật ký tưới cải ngọt',
		subtitle: 'Luống 6 · 15 phút',
		kind: 'log',
		status: 'failed',
		error: 'Mất kết nối khi gửi',
		updatedAtLabel: 'Hôm nay 07:15',
	},
	{
		id: 'sync-3',
		title: 'Ảnh chẩn đoán lá cải',
		kind: 'image',
		status: 'synced',
		updatedAtLabel: 'Hôm nay 07:02',
	},
];
