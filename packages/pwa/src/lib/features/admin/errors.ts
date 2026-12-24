import { ApiError } from '#lib/kernel/api/errors';
import { adminCopy } from './constants';

const LOGIN_ERRORS: Record<string, string> = {
	INVALID_CREDENTIALS: adminCopy.login.invalidCredentials,
	INVALID_CREDENTIALS_ADMIN: adminCopy.login.invalidCredentials,
	LOGIN_RATE_LIMITED: adminCopy.login.rateLimited,
	ACCOUNT_UNAVAILABLE: adminCopy.login.accountUnavailable,
};

/** Generic login feedback only: never expose HTTP or proxy details to the user. */
export function adminLoginErrorMessage(cause: unknown): string {
	if (!(cause instanceof ApiError)) return adminCopy.login.unavailable;
	const mapped = LOGIN_ERRORS[cause.code];
	if (mapped) return mapped;
	if (cause.code === 'NETWORK_ERROR' || cause.status === 0) return adminCopy.login.network;
	if (cause.status === 429) return adminCopy.login.rateLimited;
	if (cause.status === 400 || cause.status === 422) return adminCopy.login.invalidInput;
	return adminCopy.login.unavailable;
}
