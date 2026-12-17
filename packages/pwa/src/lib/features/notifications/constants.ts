/**
 * Copy, routes and labels for the notifications screen.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
import type { NotificationTab } from './model';

export const notificationRoutes = {
	home: '/home',
	notifications: '/notifications',
	diagnosis: '/diagnosis',
} as const;

export const notificationsCopy = {
	metaTitle: 'Thông báo — NomoGreen AI',
	metaDescription:
		'Cảnh báo thời tiết, trả lời từ chuyên gia, tin giá nông sản và nhắc việc trong ngày.',
	headerTitle: 'Thông báo',
	backLabel: 'Quay lại',
	tabsLabel: 'Lọc thông báo',
	markAllRead: 'Đánh dấu đã đọc',
	clearAll: 'Xóa tất cả',
	emptyTitle: 'Chưa có thông báo',
	emptyDescription: 'Cảnh báo thời tiết, trả lời chuyên gia và tin mới sẽ xuất hiện tại đây.',
	loading: 'Đang tải thông báo…',
	errorTitle: 'Không tải được thông báo',
	retry: 'Thử lại',
	updateErrorTitle: 'Chưa cập nhật được thông báo',
} as const;

export const notificationTabs: { value: NotificationTab; label: string }[] = [
	{ value: 'all', label: 'Mới nhất' },
	{ value: 'weather', label: 'Thời tiết' },
	{ value: 'qa', label: 'Hỏi đáp' },
];
