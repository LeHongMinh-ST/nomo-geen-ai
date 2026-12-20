import { badRequest } from '../../../shared/errors/domain-error.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VN_PHONE_PATTERN = /^0\d{9}$/;

function normalizeLoginIdentifier(raw: string): string {
  const value = raw.trim();
  if (value.includes('@')) {
    const normalized = value.toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      throw badRequest(
        'INVALID_LOGIN_IDENTIFIER',
        'Email đăng nhập không hợp lệ.',
      );
    }
    return normalized;
  }

  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('84')) digits = `0${digits.slice(2)}`;
  if (!VN_PHONE_PATTERN.test(digits)) {
    throw badRequest(
      'INVALID_LOGIN_IDENTIFIER',
      'Số điện thoại hoặc email đăng nhập không hợp lệ.',
    );
  }
  return digits;
}

function assertPasswordLength(password: string): void {
  if (password.length < 8) {
    throw badRequest('WEAK_PASSWORD', 'Mật khẩu cần ít nhất 8 ký tự.');
  }
}

export interface AccountCredentialsInput {
  loginIdentifier: string;
  password?: string;
}

export interface NormalizedAccountCredentials {
  loginIdentifier: string;
  password?: string;
}

/**
 * Normalizes a login identifier and, when a new password is supplied
 * (registration), enforces the password policy.
 */
export function normalizeAccountCredentials(
  input: AccountCredentialsInput,
): NormalizedAccountCredentials {
  const loginIdentifier = normalizeLoginIdentifier(input.loginIdentifier);
  if (input.password === undefined) return { loginIdentifier };
  assertPasswordLength(input.password);
  return { loginIdentifier, password: input.password };
}
