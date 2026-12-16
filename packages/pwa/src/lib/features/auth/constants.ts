/**
 * Copy and routes for the auth feature (login screen).
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const authRoutes = {
	login: '/login',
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
	},
	feedback: {
		accountReady: 'Thông tin hợp lệ. Cần kết nối máy chủ xác thực để đăng nhập.',
		forgotPending: 'Khôi phục mật khẩu sẽ hoạt động khi máy chủ xác thực được kết nối.',
	},
} as const;
