/**
 * Copy, routes, labels and static catalogs for the home dashboard.
 * Server-backed weather/news/notifications/profile data lives in queries.ts/model.ts.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const homeRoutes = {
	voice: '/voice',
	profile: '/profile',
	expert: '/expert',
	community: '/community',
	notifications: '/notifications',
	designSystem: '/design-system',
} as const;

/** Seed/reference catalog subset used to render household location codes. */
export const locationCatalog = {
	provinces: {
		'01': 'Hà Nội',
		'48': 'Đà Nẵng',
		'79': 'Hồ Chí Minh',
		'92': 'Cần Thơ',
	},
	communes: {
		'00001': 'Phúc Xá',
		'20194': 'Hải Châu',
		'26734': 'Bến Thành',
		'31168': 'Ninh Kiều',
	},
} as const;

export const newsFilterCategories: Record<NewsFilter, string | undefined> = {
	all: undefined,
	price: 'GIA_CA',
	technique: 'KY_THUAT',
	weather: 'THOI_TIET',
};

export const homeCopy = {
	title: 'Trang chủ — NomoGreen AI',
	metaDescription:
		'Thời tiết, hỏi đáp nhanh và tin tức nhà nông. NomoGreen đồng hành cùng cô trong việc trồng trọt, chăn nuôi.',
	greeting: 'Chào buổi sáng,',
	locationFallback: 'Địa bàn của hộ',
	notificationsLabel: 'Thông báo',
	notificationsLabelUnread: 'Thông báo, {count} tin mới',
	profileErrorTitle: 'Không tải được hồ sơ hộ',
	notificationsErrorTitle: 'Không tải được thông báo',
	retryLabel: 'Thử lại',
	askCardTitle: 'Hỏi NomoGreen',
	askCardSubtitle: 'Hỏi về cây trồng, vật nuôi',
	voiceCta: 'Nói',
	voicePrompt: '',
	weatherTitle: 'Thời tiết hôm nay',
	weatherDetail: 'Chi tiết',
	weatherLoading: 'Đang tải thời tiết…',
	weatherErrorTitle: 'Không tải được thời tiết',
	weatherUnavailable: 'Chưa cập nhật được thời tiết cho địa bàn này.',
	weatherSummaryFallback: 'Đã cập nhật từ máy chủ',
	weatherNoAlert: 'Hiện không có cảnh báo thời tiết.',
	weatherAlertAction: 'Xem chi tiết',
	weatherAlertQuestion: 'Cảnh báo thời tiết hôm nay thế nào?',
	weatherQuestion: 'Thời tiết hôm nay thế nào?',
	weatherMetrics: {
		humidity: 'Độ ẩm',
		wind: 'Gió',
		rain: 'Mưa',
		noRain: 'Không mưa',
	},
	scanTitle: 'Quét sâu bệnh',
	scanHistory: 'Lịch sử',
	scanDescription: 'Chụp ảnh cây trồng, vật nuôi bị bệnh. NomoGreen cho biết bị gì và cách xử lý.',
	scanCamera: 'Chụp ảnh',
	askTitle: 'Hỏi đáp',
	askOther: 'Hỏi câu khác',
	askSubtitle: 'Bà con hay hỏi:',
	suggestedQuestions: [
		{ id: 'tomato-yellow', question: 'Lá cà chua bị vàng là sao?' },
		{ id: 'chicken-white-droppings', question: 'Gà ủ rũ, đi phân trắng?' },
		{ id: 'spray-today', question: 'Phun thuốc hôm nay được không?' },
	] as const,
	newsTitle: 'Tin tức nhà nông',
	newsAll: 'Tất cả',
	newsLoading: 'Đang tải tin tức…',
	newsErrorTitle: 'Không tải được tin tức',
	newsEmptyTitle: 'Chưa có tin tức',
	newsEmptyDescription: 'Tin tức mới từ NomoGreen sẽ xuất hiện tại đây.',
	newsCategoryFallback: 'Tin tức',
	newsImageLabel: 'Ảnh minh hoạ',
	newsFilters: [
		{ value: 'all', label: 'Mới nhất' },
		{ value: 'price', label: 'Giá cả' },
		{ value: 'technique', label: 'Kỹ thuật' },
		{ value: 'weather', label: 'Thời tiết' },
	] as const satisfies readonly { value: NewsFilter; label: string }[],
	newsDetailTitle: 'Chi tiết tin tức',
	newsDetailLoading: 'Đang tải bài viết…',
	newsDetailErrorTitle: 'Không tải được bài viết',
	newsDetailEmpty: 'Bài viết chưa có nội dung.',
	newsDetailSourceLabel: 'Nguồn',
	newsDetailClose: 'Đóng',
	installApp: 'Cài ứng dụng',
	iosInstallHint: 'Trên iPhone: chọn Chia sẻ → “Thêm vào MH chính”.',
	toasts: {
		cameraPending: 'Chụp ảnh sẽ sớm hoạt động. Cô hỏi bằng giọng nói ngay được nhé.',
		historyEmpty: 'Chưa có lịch sử hỏi đáp.',
		newsAllPending: 'Bạn đang xem tin mới nhất.',
		weatherDefault: 'Chưa có cảnh báo mới.',
	},
} as const;

export type NewsFilter = 'all' | 'price' | 'technique' | 'weather';
