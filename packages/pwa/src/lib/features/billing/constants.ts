export const billingRoutes = {
	plan: '/profile/plan',
	farm: '/farm',
} as const;

export const billingCopy = {
	metaTitle: 'Gói của tôi — NomoGreen AI',
	metaDescription: 'Xem gói hiện tại, số lượt còn lại và danh sách gói dịch vụ.',
	headerTitle: 'Gói của tôi',
	loading: 'Đang tải thông tin gói…',
	loadErrorTitle: 'Chưa tải được thông tin gói',
	retry: 'Thử lại',
	currentTitle: 'Gói hiện tại',
	noPlan: 'Chưa kích hoạt gói',
	expiresOn: (date: string) => `Hết hạn ngày ${date}`,
	paidThrough: (date: string) => `Đã trả đến ${date}`,
	usageTitle: 'Lượt đã dùng',
	questionUsage: 'Câu hỏi',
	scanUsage: 'Quét ảnh',
	usageValue: (used: number, limit: number | null) =>
		limit === null ? `${used} · Không giới hạn` : `${used}/${limit}`,
	resetsOn: (date: string) => `Lượt mới từ ${date}`,
	plansTitle: 'Các gói dịch vụ',
	unlimited: 'Không giới hạn',
	pricePerMonth: (price: string) => `${price}/tháng`,
	planLimits: (questions: string, scans: string) => `${questions} câu hỏi · ${scans} lượt quét`,
	noPlansTitle: 'Chưa có gói dịch vụ',
	noPlansDescription: (hotline: string) =>
		`Hiện chưa có gói nào để xem. Vui lòng liên hệ quản trị viên NomoGreen qua hotline ${hotline}.`,
	contactTitle: 'Đăng ký gói',
	contactDescription: (hotline: string) =>
		`Để đăng ký hoặc đổi gói, vui lòng liên hệ quản trị viên NomoGreen qua hotline ${hotline}.`,
} as const;

export const pendingCopy = {
	metaTitle: 'Chờ kích hoạt gói — NomoGreen AI',
	metaDescription: 'Liên hệ quản trị viên NomoGreen để thanh toán và kích hoạt gói dịch vụ.',
	headerTitle: 'Kích hoạt gói dịch vụ',
	registeredTitle: 'Đăng ký thành công',
	registeredDescription:
		'Tài khoản của bạn đã được tạo và yêu cầu đăng ký đã được gửi đến quản trị viên NomoGreen.',
	contactTitle: 'Liên hệ quản trị viên NomoGreen',
	contactDescription: (hotline: string) =>
		`Vui lòng liên hệ quản trị viên NomoGreen qua hotline ${hotline} để thanh toán và kích hoạt gói. Sau khi quản trị viên xác nhận và gán gói, bạn có thể vào ứng dụng.`,
	plansTitle: 'Các gói dịch vụ',
	loadingPlans: 'Đang tải danh sách gói…',
	loadPlansErrorTitle: 'Chưa tải được danh sách gói',
	retry: 'Thử lại',
	noPlans: 'Chưa có gói dịch vụ',
	noPlansDescription: (hotline: string) =>
		`Vui lòng liên hệ quản trị viên NomoGreen qua hotline ${hotline} để biết thông tin gói.`,
	checkButton: 'Tôi đã thanh toán — Kiểm tra kích hoạt',
	checking: 'Đang kiểm tra…',
	stillInactive: 'Gói của bạn chưa được kích hoạt. Vui lòng liên hệ quản trị viên NomoGreen.',
	logout: 'Đăng xuất',
	loggingOut: 'Đang đăng xuất…',
} as const;

export function formatVnd(value: number): string {
	return `${new Intl.NumberFormat('vi-VN').format(value)} ₫`;
}

export function formatDateLabel(value: string): string {
	return value.split('-').reverse().join('/');
}
