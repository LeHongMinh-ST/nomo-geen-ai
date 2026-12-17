/**
 * Copy and routes for the auth feature (login + register screens).
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const authRoutes = {
	login: '/login',
	register: '/register',
	home: '/home',
} as const;

export const authCopy = {
	metaTitle: 'Đăng nhập — NomoGreen AI',
	metaDescription: 'Đăng nhập NomoGreen AI bằng số điện thoại hoặc email và mật khẩu.',
	logoAlt: 'NomoGreen',
	tagline: 'Sổ tay trồng trọt, chăn nuôi',
	title: 'Đăng nhập',
	subtitle: 'Nhập số điện thoại hoặc email và mật khẩu',
	account: {
		usernameLabel: 'Tài khoản',
		usernamePlaceholder: 'Số điện thoại hoặc email',
		passwordLabel: 'Mật khẩu',
		passwordPlaceholder: 'Nhập mật khẩu',
		showPassword: 'Hiện',
		hidePassword: 'Ẩn',
		showPasswordLabel: 'Hiện mật khẩu',
		hidePasswordLabel: 'Ẩn mật khẩu',
		forgotPassword: 'Quên mật khẩu?',
		button: 'Đăng nhập',
		registerPrompt: 'Chưa có tài khoản?',
		registerAction: 'Đăng ký ngay',
	},
	register: {
		metaTitle: 'Đăng ký — NomoGreen AI',
		metaDescription: 'Tạo tài khoản NomoGreen AI bằng số điện thoại hoặc email và mật khẩu.',
		title: 'Đăng ký',
		subtitle: 'Tạo tài khoản bằng số điện thoại hoặc email',
		displayNameLabel: 'Họ và tên',
		displayNamePlaceholder: 'Ví dụ: Nguyễn Thị Lan',
		usernamePlaceholder: 'Số điện thoại hoặc email',
		passwordPlaceholder: 'Ít nhất 8 ký tự',
		provinceLabel: 'Mã tỉnh/thành phố',
		provincePlaceholder: 'Ví dụ: 01',
		communeLabel: 'Mã xã/phường',
		communePlaceholder: 'Ví dụ: 00001',
		button: 'Tạo tài khoản',
		loginPrompt: 'Đã có tài khoản?',
		loginAction: 'Đăng nhập',
	},
	legal: {
		before: 'Bằng việc tiếp tục, bạn đồng ý với ',
		terms: 'Điều khoản sử dụng',
		termsHref: '/dieu-khoan',
		middle: ' và ',
		privacy: 'Chính sách bảo mật',
		privacyHref: '/chinh-sach-bao-mat',
		after: ' của NomoGreen.',
	},
	errors: {
		usernameRequired: 'Nhập tài khoản.',
		usernameShort: 'Tài khoản cần ít nhất 3 ký tự.',
		passwordRequired: 'Nhập mật khẩu.',
		passwordShort: 'Mật khẩu cần ít nhất 6 ký tự.',
		registerPasswordShort: 'Mật khẩu cần ít nhất 8 ký tự.',
		displayNameRequired: 'Nhập họ và tên.',
		provinceRequired: 'Nhập mã tỉnh/thành phố.',
		communeRequired: 'Nhập mã xã/phường.',
	},
	feedback: {
		forgotPending: 'Khôi phục mật khẩu sẽ hoạt động khi máy chủ xác thực được kết nối.',
	},
} as const;
