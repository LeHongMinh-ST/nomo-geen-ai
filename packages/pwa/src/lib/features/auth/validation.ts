import { authCopy } from './constants';

const VN_SUBSCRIBER = /^[35789]\d{8}$/;

/**
 * Chuẩn hóa SĐT di động Việt Nam sau mã +84 về 9 số nội địa (bỏ 0/84).
 * "0912 345 678", "+84 912 345 678" và "912345678" → "912345678".
 */
export function normalizeVnSubscriber(raw: string): string {
	let digits = raw.replace(/\D/g, '');
	if (digits.startsWith('84')) digits = digits.slice(2);
	if (digits.startsWith('0')) digits = digits.slice(1);
	return digits.slice(0, 9);
}

/** Hiển thị 9 số thành nhóm 3-3-3 như mock: 912 345 678. */
export function formatVnPhoneInput(raw: string): string {
	const local = normalizeVnSubscriber(raw);
	const groups = [local.slice(0, 3), local.slice(3, 6), local.slice(6, 9)].filter(
		(part) => part.length > 0,
	);
	return groups.join(' ');
}

export function isValidVnPhone(raw: string): boolean {
	return VN_SUBSCRIBER.test(normalizeVnSubscriber(raw));
}

export function getPhoneError(raw: string): string | undefined {
	return isValidVnPhone(raw) ? undefined : authCopy.errors.phoneInvalid;
}

export interface AccountErrors {
	username?: string;
	password?: string;
}

export function validateAccount(username: string, password: string): AccountErrors {
	const errors: AccountErrors = {};
	const trimmed = username.trim();

	if (trimmed.length === 0) errors.username = authCopy.errors.usernameRequired;
	else if (trimmed.length < 3) errors.username = authCopy.errors.usernameShort;

	if (password.length === 0) errors.password = authCopy.errors.passwordRequired;
	else if (password.length < 6) errors.password = authCopy.errors.passwordShort;

	return errors;
}
