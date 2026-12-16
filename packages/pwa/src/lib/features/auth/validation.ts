import { authCopy } from './constants';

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
