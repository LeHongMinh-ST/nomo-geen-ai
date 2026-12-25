import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/kernel/api';
import LoginScreen from '../components/LoginScreen.svelte';
import RegisterScreen from '../components/RegisterScreen.svelte';
import type * as AuthStore from '../store.svelte';

const authMocks = vi.hoisted(() => ({
	login: vi.fn(),
	register: vi.fn(),
	hasPlanAccess: vi.fn(() => true),
}));

const navigationMocks = vi.hoisted(() => ({
	goto: vi.fn(),
}));

vi.mock('../store.svelte', async (importOriginal) => {
	const actual = await importOriginal<typeof AuthStore>();
	return {
		...actual,
		login: authMocks.login,
		register: authMocks.register,
		hasPlanAccess: authMocks.hasPlanAccess,
	};
});

vi.mock('$app/navigation', async (importOriginal) => {
	const actual = await importOriginal<{ goto: (...args: unknown[]) => unknown }>();
	return { ...actual, goto: navigationMocks.goto };
});

describe('LoginScreen', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		authMocks.login.mockResolvedValue(undefined);
		authMocks.hasPlanAccess.mockReturnValue(true);
		navigationMocks.goto.mockResolvedValue(undefined);
	});

	it('hiển thị form đăng nhập, ẩn/hiện mật khẩu và liên kết đăng ký', async () => {
		const { getByRole, getByLabelText, queryByRole } = render(LoginScreen);
		expect(getByRole('heading', { level: 1, name: 'Chào mừng bạn trở lại' })).toBeTruthy();
		const password = getByLabelText('Mật khẩu');
		expect(password.getAttribute('type')).toBe('password');

		await fireEvent.click(getByRole('button', { name: 'Hiện mật khẩu' }));
		expect(password.getAttribute('type')).toBe('text');
		await fireEvent.click(getByRole('button', { name: 'Ẩn mật khẩu' }));
		expect(password.getAttribute('type')).toBe('password');

		await fireEvent.click(getByRole('button', { name: 'Đăng ký' }));
		expect(navigationMocks.goto).toHaveBeenCalledWith('/register');
		expect(authMocks.login).not.toHaveBeenCalled();
		expect(queryByRole('alert')).toBeNull();
	});

	it('chặn submit khi thiếu số điện thoại hoặc mật khẩu', async () => {
		const { getByRole, getByLabelText, queryByRole } = render(LoginScreen);
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));
		await waitFor(() => {
			expect(getByRole('alert').textContent).toBe('Vui lòng nhập số điện thoại.');
		});

		await fireEvent.input(getByLabelText('Số điện thoại'), {
			target: { value: '912345678' },
		});
		await waitFor(() => expect(queryByRole('alert')).toBeNull());
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));
		await waitFor(() => {
			expect(getByRole('alert').textContent).toBe('Vui lòng nhập mật khẩu.');
		});
		expect(authMocks.login).not.toHaveBeenCalled();
	});

	it('chuẩn hoá số 9 số/+84, gọi login và chuyển tới /home khi đã có gói', async () => {
		const { getByRole, getByLabelText } = render(LoginScreen);
		await fireEvent.input(getByLabelText('Số điện thoại'), {
			target: { value: '84912345678' },
		});
		await fireEvent.input(getByLabelText('Mật khẩu'), {
			target: { value: 'MatKhau123' },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));

		await waitFor(() => {
			expect(authMocks.login).toHaveBeenCalledWith('0912345678', 'MatKhau123');
			expect(navigationMocks.goto).toHaveBeenCalledWith('/home', { replaceState: true });
		});
	});

	it('chuyển tới /pending khi tài khoản chưa được kích hoạt gói', async () => {
		authMocks.hasPlanAccess.mockReturnValue(false);
		const { getByRole, getByLabelText } = render(LoginScreen);
		await fireEvent.input(getByLabelText('Số điện thoại'), {
			target: { value: '912345678' },
		});
		await fireEvent.input(getByLabelText('Mật khẩu'), {
			target: { value: 'MatKhau123' },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));

		await waitFor(() => {
			expect(navigationMocks.goto).toHaveBeenCalledWith('/pending', { replaceState: true });
		});
	});

	it('giữ nguyên email khi đăng nhập bằng tài khoản email', async () => {
		const { getByRole, getByLabelText } = render(LoginScreen);
		await fireEvent.input(getByLabelText('Số điện thoại'), {
			target: { value: 'lan@example.com' },
		});
		await fireEvent.input(getByLabelText('Mật khẩu'), {
			target: { value: 'MatKhau123' },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));

		await waitFor(() => {
			expect(authMocks.login).toHaveBeenCalledWith('lan@example.com', 'MatKhau123');
		});
	});

	it('hiển thị lỗi từ API, bật lại nút và không chuyển trang', async () => {
		authMocks.login.mockRejectedValueOnce(
			new ApiError('INVALID_CREDENTIALS', 'Số điện thoại/email hoặc mật khẩu không đúng.', 401),
		);
		const { getByRole, getByLabelText, queryByRole } = render(LoginScreen);
		await fireEvent.input(getByLabelText('Số điện thoại'), {
			target: { value: '912345678' },
		});
		await fireEvent.input(getByLabelText('Mật khẩu'), {
			target: { value: 'SaiMatKhau' },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));

		await waitFor(() => {
			expect(getByRole('alert').textContent).toContain(
				'Số điện thoại/email hoặc mật khẩu không đúng.',
			);
		});
		const button = getByRole('button', { name: 'Đăng nhập' }) as HTMLButtonElement;
		expect(button.disabled).toBe(false);
		expect(navigationMocks.goto).not.toHaveBeenCalled();

		await fireEvent.input(getByLabelText('Số điện thoại'), {
			target: { value: '912345679' },
		});
		await waitFor(() => expect(queryByRole('alert')).toBeNull());
	});

	it('hiển thị thông báo cho quên mật khẩu và mạng xã hội', async () => {
		const { getByRole } = render(LoginScreen);
		await fireEvent.click(getByRole('button', { name: 'Quên mật khẩu?' }));
		expect(getByRole('status').textContent).toContain(
			'Khôi phục mật khẩu sẽ hoạt động khi máy chủ xác thực được kết nối.',
		);
		await fireEvent.click(getByRole('button', { name: 'Tiếp tục với Zalo' }));
		expect(getByRole('status').textContent).toContain('Đăng nhập bằng Zalo sẽ sớm được hỗ trợ.');
		expect(authMocks.login).not.toHaveBeenCalled();
	});
});

describe('RegisterScreen', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		authMocks.register.mockResolvedValue(undefined);
		navigationMocks.goto.mockResolvedValue(undefined);
	});

	async function fillValidForm(getByLabelText: (text: string) => HTMLElement) {
		await fireEvent.input(getByLabelText('Họ và tên'), { target: { value: '  Trần Văn Nông  ' } });
		await fireEvent.input(getByLabelText('Số điện thoại'), { target: { value: '912345678' } });
		await fireEvent.input(getByLabelText('Mật khẩu'), { target: { value: 'MatKhau123' } });
		await fireEvent.input(getByLabelText('Xác nhận mật khẩu'), { target: { value: 'MatKhau123' } });
	}

	it('kiểm tra lần lượt họ tên, số điện thoại, mật khẩu, xác nhận và điều khoản', async () => {
		const container = render(RegisterScreen);
		const { getByRole, getByLabelText } = container;
		const submit = getByRole('button', { name: 'Tạo tài khoản' });
		const agree = getByLabelText(
			'Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật',
		) as HTMLInputElement;

		expect(agree.checked).toBe(true);
		await fireEvent.click(submit);
		expect(getByRole('alert').textContent).toBe('Vui lòng nhập họ và tên.');

		await fireEvent.input(getByLabelText('Họ và tên'), { target: { value: 'Trần Văn Nông' } });
		await fireEvent.input(getByLabelText('Số điện thoại'), { target: { value: '123' } });
		await fireEvent.click(submit);
		expect(getByRole('alert').textContent).toBe('Số điện thoại chưa hợp lệ.');

		await fireEvent.input(getByLabelText('Số điện thoại'), { target: { value: '912345678' } });
		await fireEvent.input(getByLabelText('Mật khẩu'), { target: { value: 'ngan' } });
		await fireEvent.click(submit);
		expect(getByRole('alert').textContent).toBe('Mật khẩu cần ít nhất 8 ký tự.');

		await fireEvent.input(getByLabelText('Mật khẩu'), { target: { value: 'MatKhau123' } });
		await fireEvent.input(getByLabelText('Xác nhận mật khẩu'), {
			target: { value: 'MatKhau124' },
		});
		await fireEvent.click(submit);
		expect(getByRole('alert').textContent).toBe('Mật khẩu xác nhận không khớp.');

		await fireEvent.input(getByLabelText('Xác nhận mật khẩu'), {
			target: { value: 'MatKhau123' },
		});
		await fireEvent.click(agree);
		expect(agree.checked).toBe(false);
		await fireEvent.click(submit);
		expect(getByRole('alert').textContent).toBe(
			'Vui lòng đồng ý với Điều khoản sử dụng và Chính sách bảo mật.',
		);
		expect(authMocks.register).not.toHaveBeenCalled();
	});

	it('gửi đúng payload đăng ký với SĐT chuẩn hoá và chuyển tới /pending', async () => {
		const container = render(RegisterScreen);
		await fillValidForm(container.getByLabelText);
		await fireEvent.click(container.getByRole('button', { name: 'Tạo tài khoản' }));

		await waitFor(() => {
			expect(authMocks.register).toHaveBeenCalledWith({
				displayName: 'Trần Văn Nông',
				loginIdentifier: '0912345678',
				password: 'MatKhau123',
				provinceCode: '01',
				communeCode: '00004',
			});
			expect(navigationMocks.goto).toHaveBeenCalledWith('/pending', { replaceState: true });
		});
	});

	it('hiện/ẩn mật khẩu và hiển thị lỗi trùng tài khoản từ API', async () => {
		authMocks.register.mockRejectedValueOnce(
			new ApiError('LOGIN_IDENTIFIER_TAKEN', 'Số điện thoại hoặc email này đã được đăng ký.', 409),
		);
		const container = render(RegisterScreen);
		const password = container.getByLabelText('Mật khẩu');
		expect(password.getAttribute('type')).toBe('password');
		await fireEvent.click(container.getByRole('button', { name: 'Hiện mật khẩu' }));
		expect(password.getAttribute('type')).toBe('text');

		await fillValidForm(container.getByLabelText);
		await fireEvent.click(container.getByRole('button', { name: 'Tạo tài khoản' }));
		await waitFor(() => {
			expect(container.getByRole('alert').textContent).toContain(
				'Số điện thoại hoặc email này đã được đăng ký.',
			);
		});
		const button = container.getByRole('button', { name: 'Tạo tài khoản' }) as HTMLButtonElement;
		expect(button.disabled).toBe(false);
		expect(navigationMocks.goto).not.toHaveBeenCalled();
	});

	it('hiển thị thông báo mạng xã hội và chuyển sang đăng nhập', async () => {
		const { getByRole } = render(RegisterScreen);
		await fireEvent.click(getByRole('button', { name: 'Tiếp tục với Google' }));
		expect(getByRole('status').textContent).toContain('Đăng ký bằng Google sẽ sớm được hỗ trợ.');
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));
		expect(navigationMocks.goto).toHaveBeenCalledWith('/login');
		expect(authMocks.register).not.toHaveBeenCalled();
	});
});
