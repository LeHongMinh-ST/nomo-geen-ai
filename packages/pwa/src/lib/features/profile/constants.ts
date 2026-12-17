/**
 * Copy, routes and sample data for the personal area:
 * Cá nhân, Thông tin cá nhân, Cài đặt, Hỗ trợ.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const profileRoutes = {
	profile: '/profile',
	info: '/profile/info',
	settings: '/profile/settings',
	support: '/profile/support',
	home: '/home',
	expert: '/expert',
	community: '/community',
	voice: '/voice',
	login: '/login',
} as const;

export const profileCopy = {
	metaTitle: 'Cá nhân — NomoGreen AI',
	metaDescription: 'Quản lý thông tin cá nhân, cài đặt giọng nói và nhận hỗ trợ từ NomoGreen.',
	logoAlt: 'NomoGreen',
	tagline: 'Sổ tay trồng trọt, chăn nuôi',
	avatarInitial: 'L',
	userName: 'Nguyễn Thị Lan',
	summaryHint: 'Xem thông tin cá nhân',
	managementSection: 'Quản lý cá nhân',
	supportSection: 'Cài đặt & hỗ trợ',
	menu: {
		garden: 'Vườn nhà tôi',
		utilities: 'Tiện ích',
		history: 'Lịch sử hỏi đáp',
		diary: 'Nhật ký',
		settings: 'Cài đặt',
		support: 'Hỗ trợ',
		logout: 'Đăng xuất',
	},
	toasts: {
		gardenPending: 'Vườn nhà tôi đang được hoàn thiện.',
		utilitiesPending: 'Tiện ích đang được hoàn thiện.',
		historyPending: 'Lịch sử hỏi đáp đang được hoàn thiện.',
		diaryPending: 'Nhật ký đang được hoàn thiện.',
		cameraPending: 'Chụp ảnh chẩn đoán sẽ sớm hoạt động. Cô hỏi bằng giọng nói ngay được nhé.',
	},
	logout: {
		title: 'Đăng xuất?',
		description: 'Cô sẽ cần đăng nhập lại để tiếp tục dùng NomoGreen.',
		confirmLabel: 'Đăng xuất',
		cancelLabel: 'Ở lại',
	},
} as const;

export const personalInfoCopy = {
	metaTitle: 'Thông tin cá nhân — NomoGreen AI',
	metaDescription: 'Thông tin cá nhân của cô Lan dùng cho tư vấn cây trồng, vật nuôi.',
	headerTitle: 'Thông tin cá nhân',
	avatarInitial: 'L',
	changeAvatar: 'Đổi ảnh đại diện',
	fields: [
		{ id: 'name', label: 'Họ và tên', value: 'Nguyễn Thị Lan' },
		{ id: 'phone', label: 'Số điện thoại', value: '0912 345 678' },
		{ id: 'birth-year', label: 'Năm sinh', value: '1968' },
		{ id: 'address', label: 'Địa chỉ', value: 'Xã Uy Nỗ, Đông Anh, Hà Nội' },
	] as const,
	editCta: 'Nói để sửa thông tin',
	editPrompt: 'Tôi muốn sửa thông tin cá nhân',
	editHint: 'Ví dụ: “Sửa năm sinh thành 1969”',
	toasts: {
		avatarPending: 'Đổi ảnh đại diện sẽ sớm hoạt động.',
	},
} as const;

export const settingsCopy = {
	metaTitle: 'Cài đặt — NomoGreen AI',
	metaDescription: 'Cài đặt chữ to, đọc câu trả lời, thông báo và vùng giọng nói.',
	headerTitle: 'Cài đặt',
	largeTextTitle: 'Chữ to',
	largeTextDescription: 'Để đọc dễ hơn trên điện thoại',
	readAnswersTitle: 'Đọc to câu trả lời',
	readAnswersDescription: 'NomoGreen đọc cho cô nghe',
	notificationsTitle: 'Thông báo',
	notificationsDescription: 'Nhắc việc, cảnh báo thời tiết',
	voiceTitle: 'Giọng nói',
	voiceDescription: 'Để NomoGreen nghe rõ hơn',
	voiceSheetTitle: 'Chọn vùng giọng',
	voiceSheetDescription: 'NomoGreen sẽ ưu tiên nhận giọng nói theo vùng cô chọn.',
} as const;

export const supportCopy = {
	metaTitle: 'Hỗ trợ — NomoGreen AI',
	metaDescription: 'Gọi tổng đài NomoGreen miễn phí hoặc xem hướng dẫn sử dụng.',
	headerTitle: 'Hỗ trợ',
	hotlineTitle: 'Gọi tổng đài 1800 6868',
	hotlineNote: 'Miễn phí · 7:00 – 21:00 hằng ngày',
	hotlineHref: 'tel:18006868',
	items: {
		guide: 'Hướng dẫn sử dụng',
		terms: 'Điều khoản & quyền riêng tư',
		feedback: 'Góp ý cho NomoGreen',
	},
	version: 'NomoGreen phiên bản 1.0.0 (MVP)',
	toasts: {
		guidePending: 'Hướng dẫn sử dụng đang được hoàn thiện.',
		termsPending: 'Điều khoản & quyền riêng tư đang được hoàn thiện.',
		feedbackPending: 'Góp ý cho NomoGreen đang được hoàn thiện.',
	},
} as const;
