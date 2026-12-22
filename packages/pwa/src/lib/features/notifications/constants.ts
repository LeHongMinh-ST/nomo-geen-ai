/**
 * Copy, routes and labels for the notifications screen.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
import type { NotificationTab } from './model';

export const notificationRoutes = {
	home: '/home',
	notifications: '/notifications',
	settings: '/profile/settings',
	diagnosis: '/capture',
} as const;

export const notificationsCopy = {
	metaTitle: 'Thông báo — NomoGreen AI',
	metaDescription:
		'Cảnh báo thời tiết, trả lời từ chuyên gia, tin giá nông sản và nhắc việc trong ngày.',
	headerTitle: 'Thông báo',
	backLabel: 'Quay lại',
	tabsLabel: 'Lọc thông báo',
	markAllRead: 'Đánh dấu đã đọc',
	clearAll: 'Xoá tất cả',
	clearing: 'Đang xoá…',
	openNotification: 'Xem thông báo',
	settingsLabel: 'Cài đặt thông báo',
	emptyTitle: 'Chưa có thông báo mới',
	emptyDescription:
		'NomoGreen sẽ báo khi đến giờ chăm sóc, thời tiết xấu hay có kết quả quét cần lưu.',
	loading: 'Đang tải thông báo…',
	errorTitle: 'Không tải được thông báo',
	retry: 'Thử lại',
	updateErrorTitle: 'Chưa cập nhật được thông báo',
} as const;

export const notificationTabs: { value: NotificationTab; label: string }[] = [
	{ value: 'all', label: 'Mới nhất' },
	{ value: 'reminder', label: 'Nhắc việc' },
	{ value: 'weather', label: 'Thời tiết' },
];

export const notificationComponentsCopy = {
	center: {
		sectionLabel: 'Trung tâm thông báo',
		markAllRead: 'Đọc hết',
		clearAll: 'Xóa tất cả',
		loading: 'Đang tải thông báo…',
		errorTitle: 'Không tải được thông báo',
		retry: 'Thử lại',
		offline: 'Đang offline — thông báo đã tải vẫn xem được, thao tác mới sẽ đồng bộ khi có mạng.',
		emptyTitle: 'Chưa có thông báo',
		emptyDescription: 'Cảnh báo thời tiết, nhắc việc và kết quả AI sẽ xuất hiện tại đây.',
		markingAll: 'Đang đánh dấu…',
		clearing: 'Đang xóa…',
		tabLabel: 'Lọc thông báo',
	},
	tabs: {
		defaultLabel: 'Lọc thông báo',
		unreadSuffix: 'chưa đọc',
	},
	item: {
		unreadLabel: 'Chưa đọc',
		readLabel: 'Đã đọc',
		markRead: 'Đánh dấu đã đọc',
		marking: 'Đang cập nhật…',
		openDefault: 'Xem thông báo',
	},
	categories: {
		weather: 'Thời tiết',
		qa: 'Hỏi đáp',
		reminder: 'Nhắc việc',
		news: 'Cộng đồng',
		safety: 'An toàn',
	},
	digest: {
		defaultTitle: 'Thông báo buổi sáng',
		subtitle: (time: string) => `Gom nhắc việc cùng ngày · ${time}`,
		safetyBadge: 'Ưu tiên an toàn',
		quietNote: (range: string) => `Trong giờ yên lặng ${range}, cảnh báo an toàn vẫn được gửi.`,
		readAloud: 'Nghe đọc',
		dismiss: 'Đã xem',
		empty: 'Không có việc nào cho hôm nay — nghỉ ngơi nhé.',
		loading: 'Đang gom thông báo buổi sáng…',
		viewAll: 'Xem tất cả thông báo',
	},
	quietHours: {
		title: 'Giờ yên lặng',
		subtitle:
			'Không gửi nhắc việc thường trong khung giờ này; cảnh báo an toàn khẩn cấp vẫn được gửi.',
		enableLabel: 'Bật giờ yên lặng',
		startLabel: 'Bắt đầu',
		endLabel: 'Kết thúc',
		summary: (start: string, end: string) => `Yên lặng từ ${start} đến ${end}`,
		sameTimeError: 'Giờ bắt đầu và kết thúc không được trùng nhau.',
		safetyNote: 'Cảnh báo hết cách ly, thời tiết nguy hiểm và nghi dịch vẫn được gửi.',
	},
	permission: {
		title: 'Bật thông báo cho NomoGreen',
		defaultText: 'Nhận nhắc lịch, cảnh báo thời tiết và cảnh báo an toàn đúng lúc.',
		defaultNote: 'Có thể tắt từng loại trong Cài đặt thông báo; luôn tôn trọng giờ yên lặng.',
		enable: 'Bật thông báo',
		enabling: 'Đang xin quyền…',
		notNow: 'Để sau',
		grantedTitle: 'Thông báo đã được bật',
		grantedText: 'NomoGreen sẽ nhắc việc và cảnh báo an toàn theo cài đặt của bạn.',
		deniedTitle: 'Thông báo đang bị tắt',
		deniedText: 'Bạn có thể bật lại trong phần cài đặt thông báo của trình duyệt hoặc ứng dụng.',
		unsupportedTitle: 'Thiết bị chưa hỗ trợ thông báo đẩy',
		unsupportedText: 'Bạn vẫn thấy nhắc việc và cảnh báo trong ứng dụng khi mở NomoGreen.',
		retry: 'Thử bật lại',
	},
} as const;

export const quietHoursHourOptions = Array.from({ length: 48 }, (_, index) => {
	const hours = Math.floor(index / 2);
	const minutes = index % 2 === 0 ? '00' : '30';
	const value = `${String(hours).padStart(2, '0')}:${minutes}`;
	return { value, label: value };
});
