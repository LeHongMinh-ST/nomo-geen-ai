import { authCopy } from './constants';

export interface AccountErrors {
	username?: string;
	password?: string;
}

export interface RegisterErrors extends AccountErrors {
	displayName?: string;
	provinceCode?: string;
	communeCode?: string;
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

export function validateRegister(input: {
	displayName: string;
	username: string;
	password: string;
	provinceCode: string;
	communeCode: string;
}): RegisterErrors {
	const errors: RegisterErrors = validateAccount(input.username, input.password);
	if (input.password.length > 0 && input.password.length < 8) {
		errors.password = authCopy.errors.registerPasswordShort;
	}
	if (input.displayName.trim().length === 0) {
		errors.displayName = authCopy.errors.displayNameRequired;
	}
	if (input.provinceCode.trim().length === 0) {
		errors.provinceCode = authCopy.errors.provinceRequired;
	}
	if (input.communeCode.trim().length === 0) {
		errors.communeCode = authCopy.errors.communeRequired;
	}
	return errors;
}
