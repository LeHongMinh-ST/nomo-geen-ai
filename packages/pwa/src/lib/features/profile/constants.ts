/**
 * Copy, routes and sample data for the personal area:
 * Cá nhân, Thông tin cá nhân, Cài đặt, Hỗ trợ.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const profileRoutes = {
	profile: '/profile',
	farm: '/farm',
	info: '/profile/info',
	settings: '/profile/settings',
	support: '/profile/support',
	home: '/home',
	ai: '/voice',
	voice: '/voice',
	login: '/login',
} as const;

export const profileCopy = {
	metaTitle: 'Cá nhân — NomoGreen AI',
	metaDescription: 'Quản lý thông tin cá nhân, cài đặt giọng nói và nhận hỗ trợ từ NomoGreen.',
	logoAlt: 'NomoGreen',
	tagline: 'Sổ tay trồng trọt, chăn nuôi',
	summaryHint: 'Xem thông tin cá nhân',
	managementSection: 'Quản lý cá nhân',
	supportSection: 'Cài đặt & hỗ trợ',
	menu: {
		garden: 'Vườn nhà tôi',
		history: 'Lịch sử hỏi đáp',
		settings: 'Cài đặt',
		support: 'Hỗ trợ',
		logout: 'Đăng xuất',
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
	metaDescription: 'Thông tin cá nhân của hộ đang đăng nhập dùng cho tư vấn cây trồng, vật nuôi.',
	headerTitle: 'Thông tin cá nhân',
	emptyValue: 'Chưa cập nhật',
	fields: {
		name: 'Họ và tên',
		account: 'Tài khoản',
		location: 'Địa bàn',
		goals: 'Mục tiêu sản xuất',
		sensitiveGroups: 'Nhóm cần chú ý',
	},
	goalLabels: {
		family_food: 'Tự cung tự cấp',
		market_sale: 'Bán ra thị trường',
		safe_produce: 'Sản xuất an toàn',
		cost_saving: 'Tiết kiệm chi phí',
	} as Record<string, string>,
	sensitiveGroupLabels: {
		children: 'Trẻ nhỏ',
		elderly: 'Người cao tuổi',
		pregnant: 'Phụ nữ mang thai',
	} as Record<string, string>,
	editCta: 'Nói để sửa thông tin',
	editPrompt: 'Tôi muốn sửa thông tin cá nhân',
	editHint: 'Ví dụ: “Sửa họ tên thành Nguyễn Văn A”',
} as const;

export const settingsCopy = {
	metaTitle: 'Cài đặt — NomoGreen AI',
	metaDescription: 'Cài đặt chữ to và thông báo.',
	headerTitle: 'Cài đặt',
	largeTextTitle: 'Chữ to',
	largeTextDescription: 'Để đọc dễ hơn trên điện thoại',
	notificationsTitle: 'Thông báo',
	notificationsDescription: 'Nhắc việc, cảnh báo thời tiết',
} as const;

export const supportCopy = {
	metaTitle: 'Hỗ trợ — NomoGreen AI',
	metaDescription: 'Gọi tổng đài NomoGreen miễn phí để được hỗ trợ.',
	headerTitle: 'Hỗ trợ',
	hotlineTitle: 'Gọi tổng đài 1800 6868',
	hotlineNote: 'Miễn phí · 7:00 – 21:00 hằng ngày',
	hotlineHref: 'tel:18006868',
	version: 'NomoGreen phiên bản 1.0.0 (MVP)',
} as const;

export const profileComponentsCopy = {
	header: {
		loadingLabel: 'Đang tải hồ sơ',
		editLabel: 'Sửa thông tin',
		defaultRole: 'Chủ hộ',
		noPhone: 'Chưa cập nhật số điện thoại',
	},
	members: {
		title: 'Thành viên hộ gia đình',
		subtitle: 'Cùng ghi nhật ký và nhận nhắc việc trong nhà.',
		addLabel: 'Thêm thành viên',
		editLabel: (name: string) => `Sửa ${name}`,
		removeLabel: (name: string) => `Xóa ${name}`,
		ownerBadge: 'Chủ hộ',
		memberBadge: 'Thành viên',
		removeConfirmTitle: 'Xóa thành viên?',
		removeConfirmDescription: (name: string) =>
			`${name} sẽ không còn nhận nhắc việc và không thể ghi nhật ký.`,
		removeConfirmLabel: 'Xóa thành viên',
		cancelLabel: 'Giữ lại',
		emptyTitle: 'Chưa có thành viên nào',
		emptyDescription: 'Thêm người cùng chăm vườn, chuồng để cả nhà cùng ghi nhật ký.',
		loading: 'Đang tải thành viên…',
		errorTitle: 'Chưa tải được danh sách thành viên',
		retry: 'Thử lại',
		sensitiveLabel: (groups: string) => `Cần chú ý: ${groups}`,
	},
	memberForm: {
		titleCreate: 'Thêm thành viên',
		titleEdit: 'Sửa thành viên',
		description: 'Thông tin dùng để chia sẻ nhật ký và nhắc việc trong hộ.',
		nameLabel: 'Họ và tên',
		namePlaceholder: 'Ví dụ: Nguyễn Văn Hùng',
		relationLabel: 'Quan hệ với chủ hộ',
		relationPlaceholder: 'Chọn quan hệ',
		roleLabel: 'Vai trò',
		roles: [
			{ value: 'member', label: 'Thành viên', description: 'Ghi nhật ký và nhận nhắc việc' },
			{ value: 'owner', label: 'Chủ hộ', description: 'Quản lý thành viên và cài đặt' },
		] as const,
		birthYearLabel: 'Năm sinh (không bắt buộc)',
		birthYearPlaceholder: 'Ví dụ: 1968',
		sensitiveLabel: 'Nhóm cần chú ý khi cảnh báo hóa chất',
		relations: [
			{ value: 'spouse', label: 'Vợ/Chồng' },
			{ value: 'child', label: 'Con' },
			{ value: 'parent', label: 'Cha/Mẹ' },
			{ value: 'sibling', label: 'Anh/Chị/Em' },
			{ value: 'other', label: 'Khác' },
		] as const,
		sensitiveOptions: [
			{ value: 'children', label: 'Trẻ nhỏ' },
			{ value: 'elderly', label: 'Người cao tuổi' },
			{ value: 'pregnant', label: 'Phụ nữ mang thai' },
		] as const,
		nameRequired: 'Vui lòng nhập họ và tên.',
		relationRequired: 'Vui lòng chọn quan hệ.',
		birthYearInvalid: 'Năm sinh phải gồm 4 chữ số.',
		save: 'Lưu thành viên',
		saving: 'Đang lưu…',
		cancel: 'Hủy',
		delete: 'Xóa thành viên',
	},
	notificationSettings: {
		title: 'Cài đặt thông báo',
		subtitle: 'Ưu tiên cảnh báo an toàn, gom nhắc việc buổi sáng và tôn trọng giờ yên lặng.',
		masterLabel: 'Bật thông báo',
		masterDescription: 'Nhận nhắc việc và cảnh báo trên ứng dụng',
		weatherLabel: 'Cảnh báo thời tiết',
		weatherDescription: 'Mưa lớn, gió mạnh, rủi ro ao thiếu oxy',
		scheduleLabel: 'Nhắc lịch chăm sóc',
		scheduleDescription: 'Việc tưới, bón, tiêm phòng, thu hoạch',
		safetyLabel: 'Cảnh báo an toàn & cách ly',
		safetyDescription: 'Luôn bật để không bỏ lỡ ngày an toàn thực phẩm',
		communityLabel: 'Cộng đồng & chuyên gia',
		communityDescription: 'Trả lời từ chuyên gia, tin cộng đồng',
		aiResultsLabel: 'Kết quả AI nền',
		aiResultsDescription: 'Kết quả chẩn đoán ảnh, đọc nhãn chạy nền',
		offNote: 'Thông báo đang tắt — chỉ cảnh báo an toàn khẩn cấp vẫn hiển thị trong ứng dụng.',
	},
	textScale: {
		title: 'Chữ to',
		label: 'Dùng chữ lớn',
		description: 'Nhân toàn bộ thang chữ ×1,15 để đọc dễ hơn trên điện thoại',
		previewLabel: 'Xem trước',
		previewText: 'Cải ngọt luống 6 an toàn thu hoạch từ 22/12 lúc 07:30.',
		note: 'Chữ nhỏ nhất luôn ≥ 12px; giao diện tự xuống dòng, không cắt chữ.',
	},
	privacy: {
		title: 'Quyền riêng tư & dữ liệu',
		subtitle: 'NomoGreen chỉ lưu dữ liệu cần thiết để tư vấn và bảo vệ an toàn thực phẩm.',
		points: [
			'Vị trí chỉ lưu Tỉnh/Xã và tọa độ GPS đã làm tròn; không lưu địa chỉ chi tiết.',
			'Trang QR công khai mặc định ẩn vị trí chính xác và thông tin cá nhân.',
			'Dữ liệu chưa xác nhận không đưa vào cảnh báo an toàn, báo cáo hay QR.',
		],
		exportTitle: 'Xuất dữ liệu của tôi',
		exportDescription: 'Tải bản sao nhật ký, hồ sơ trang trại và cài đặt.',
		exportLabel: 'Xuất dữ liệu',
		exporting: 'Đang chuẩn bị dữ liệu…',
		deleteTitle: 'Xóa dữ liệu của tôi',
		deleteDescription: 'Xóa vĩnh viễn dữ liệu hộ trên thiết bị và yêu cầu xóa trên máy chủ.',
		deleteLabel: 'Xóa dữ liệu',
		deleting: 'Đang xử lý…',
		deleteConfirmTitle: 'Xóa toàn bộ dữ liệu?',
		deleteConfirmDescription:
			'Hành động này không thể hoàn tác. Nhật ký, trang trại và cài đặt của hộ sẽ bị xóa.',
		deleteConfirmLabel: 'Xóa vĩnh viễn',
		cancelLabel: 'Hủy',
	},
} as const;
