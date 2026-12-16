import { describe, expect, it } from 'vitest';
import { authCopy } from '../constants';
import { validateAccount } from '../validation';

describe('auth constants', () => {
	it('giai đoạn đầu chỉ đăng nhập bằng tài khoản và mật khẩu', () => {
		expect(authCopy.subtitle).toBe('Nhập số điện thoại hoặc email và mật khẩu');
		expect(authCopy.account.usernamePlaceholder).toBe('Số điện thoại hoặc email');
		expect(authCopy.account.passwordLabel).toBe('Mật khẩu');
		expect(authCopy.account.button).toBe('Đăng nhập');
		expect(authCopy).not.toHaveProperty('tabs');
		expect(JSON.stringify(authCopy)).not.toMatch(/zalo|google|apple|mã otp/i);
	});
});

describe('validateAccount', () => {
	it('báo lỗi khi thiếu hoặc quá ngắn', () => {
		expect(validateAccount('', '')).toEqual({
			username: authCopy.errors.usernameRequired,
			password: authCopy.errors.passwordRequired,
		});
		expect(validateAccount('ab', '12345')).toEqual({
			username: authCopy.errors.usernameShort,
			password: authCopy.errors.passwordShort,
		});
	});

	it('chấp nhận tài khoản và mật khẩu hợp lệ', () => {
		expect(validateAccount('  lan@example.com ', 'matkhau123')).toEqual({});
	});
});
