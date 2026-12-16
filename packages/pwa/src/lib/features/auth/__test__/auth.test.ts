import { describe, expect, it } from 'vitest';
import { authCopy, socialChannels } from '../constants';
import {
	formatVnPhoneInput,
	getPhoneError,
	isValidVnPhone,
	normalizeVnSubscriber,
	validateAccount,
} from '../validation';

describe('auth constants', () => {
	it('giai đoạn đầu có cả số điện thoại và tài khoản + mật khẩu', () => {
		expect(authCopy.tabs.map((tab) => tab.value)).toEqual(['phone', 'account']);
		expect(authCopy.account.passwordLabel).toBe('Mật khẩu');
		expect(authCopy.account.button).toBe('Đăng nhập');
	});

	it('chỉ có Zalo và Google, không có Apple khi chưa có native iOS', () => {
		expect(socialChannels.map((channel) => channel.id)).toEqual(['zalo', 'google']);
		expect(JSON.stringify(authCopy)).not.toMatch(/apple/i);
	});
});

describe('Vietnamese phone helpers', () => {
	it('chuẩn hóa 0/84/+84 về 9 số nội địa', () => {
		expect(normalizeVnSubscriber('0912345678')).toBe('912345678');
		expect(normalizeVnSubscriber('+84 912 345 678')).toBe('912345678');
		expect(normalizeVnSubscriber('84912345678')).toBe('912345678');
	});

	it('format thành nhóm 3-3-3 trong lúc nhập', () => {
		expect(formatVnPhoneInput('0912345678')).toBe('912 345 678');
		expect(formatVnPhoneInput('912')).toBe('912');
		expect(formatVnPhoneInput('912345')).toBe('912 345');
		expect(formatVnPhoneInput('912-345-678-999')).toBe('912 345 678');
	});

	it('kiểm tra số di động 9 số hợp lệ', () => {
		expect(isValidVnPhone('912 345 678')).toBe(true);
		expect(isValidVnPhone('0912345678')).toBe(true);
		expect(isValidVnPhone('+84 912 345 678')).toBe(true);
		expect(isValidVnPhone('')).toBe(false);
		expect(isValidVnPhone('123')).toBe(false);
		expect(isValidVnPhone('112345678')).toBe(false);
		expect(getPhoneError('123')).toBe(authCopy.errors.phoneInvalid);
		expect(getPhoneError('912345678')).toBeUndefined();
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
