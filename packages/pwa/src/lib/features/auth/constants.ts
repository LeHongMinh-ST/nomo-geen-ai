/**
 * Copy and routes for the auth feature (login screen).
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const authRoutes = {
	login: '/login',
} as const;

export type LoginMode = 'phone' | 'account';

/**
 * Social sign-in channels in phase 1. Apple is deliberately omitted: Apple
 * sign-in and its platform-specific rules return only with the native iOS shell.
 */
export const socialChannels = [
	{
		id: 'zalo',
		label: 'Zalo',
		ariaLabel: 'Đăng nhập bằng Zalo',
	},
	{
		id: 'google',
		label: 'Google',
		ariaLabel: 'Đăng nhập bằng Google',
	},
] as const;

export type SocialChannel = (typeof socialChannels)[number]['id'];

export const authCopy = {
	metaTitle: 'Đăng nhập — NomoGreen AI',
	metaDescription:
		'Đăng nhập NomoGreen AI bằng số điện thoại nhận mã OTP hoặc bằng tài khoản và mật khẩu.',
	logoAlt: 'NomoGreen',
	tagline: 'Trợ lý AI cho vườn, chuồng, ao',
	title: 'Đăng nhập',
	tabsLabel: 'Cách đăng nhập',
	tabs: [
		{ value: 'phone', label: 'Số điện thoại' },
		{ value: 'account', label: 'Tài khoản' },
	] as const,
	phone: {
		subtitle: 'Nhập số điện thoại để nhận mã xác thực',
		label: 'Số điện thoại',
		placeholder: '912 345 678',
		prefix: '+84',
		validLabel: 'Số điện thoại hợp lệ',
		button: 'Nhận mã OTP',
	},
	account: {
		subtitle: 'Đăng nhập bằng tài khoản và mật khẩu',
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
	divider: 'hoặc đăng nhập bằng',
	legal: {
		before: 'Bằng việc tiếp tục, cô đồng ý với ',
		terms: 'Điều khoản sử dụng',
		termsHref: '/dieu-khoan',
		middle: ' và ',
		privacy: 'Chính sách bảo mật',
		privacyHref: '/chinh-sach-bao-mat',
		after: ' của NomoGreen.',
	},
	errors: {
		phoneInvalid: 'Số điện thoại chưa hợp lệ. Nhập 9 số, ví dụ 912 345 678.',
		usernameRequired: 'Nhập tài khoản.',
		usernameShort: 'Tài khoản cần ít nhất 3 ký tự.',
		passwordRequired: 'Nhập mật khẩu.',
		passwordShort: 'Mật khẩu cần ít nhất 6 ký tự.',
	},
	feedback: {
		phoneReady: 'Số điện thoại hợp lệ. Cần kết nối máy chủ xác thực để nhận mã OTP.',
		accountReady: 'Thông tin hợp lệ. Cần kết nối máy chủ xác thực để đăng nhập.',
		socialPending: (provider: string) =>
			`Đăng nhập bằng ${provider} sẽ hoạt động khi máy chủ xác thực được kết nối.`,
		forgotPending: 'Khôi phục mật khẩu sẽ hoạt động khi máy chủ xác thực được kết nối.',
	},
} as const;
