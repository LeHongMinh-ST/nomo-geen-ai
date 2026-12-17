/**
 * Copy, routes and sample data for the notifications screen.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
import type { NotificationItem, NotificationTab } from './model';

export const notificationRoutes = {
	home: '/home',
	notifications: '/notifications',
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
} as const;

export const notificationTabs: { value: NotificationTab; label: string }[] = [
	{ value: 'all', label: 'Mới nhất' },
	{ value: 'weather', label: 'Thời tiết' },
	{ value: 'qa', label: 'Hỏi đáp' },
];

export const initialNotifications: NotificationItem[] = [
	{
		id: 'weather-rain',
		category: 'weather',
		icon: 'mua',
		title: 'Chiều mai mưa lớn (80%)',
		body: 'Chưa nên phun thuốc hôm nay. Khơi rãnh thoát nước quanh luống.',
		timeLabel: '07:00 · Hôm nay',
		unread: true,
	},
	{
		id: 'qa-le-nam',
		category: 'qa',
		icon: 'chat',
		title: 'BS. Lê Nam đã trả lời câu hỏi của cô',
		body: '“Nghi cầu trùng. Cô tách 3 con bệnh, thay trấu khô...”',
		timeLabel: '07:25 · Hôm nay',
		unread: true,
	},
	{
		id: 'news-price',
		category: 'news',
		icon: 'nhat-ky',
		title: 'Giá bắp cải chợ Đông Anh tăng trước Tết',
		body: 'Bắp cải 12.000 đ/kg, tăng 2.000 đ so với tuần trước.',
		timeLabel: '16:30 · Hôm qua',
		unread: false,
	},
	{
		id: 'reminder-water',
		category: 'reminder',
		icon: 'lich',
		title: 'Nhắc việc: tưới luống cải ngọt',
		body: 'Khoảng 10 lít nước, nên tưới trước 17:00.',
		timeLabel: '15:00 · Hôm qua',
		unread: false,
	},
];
