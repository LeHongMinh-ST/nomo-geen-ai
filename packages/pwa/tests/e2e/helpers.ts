import { randomInt, randomUUID } from 'node:crypto';
import type { APIRequestContext, Response } from '@playwright/test';

export const API_BASE_URL = process.env.E2E_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';
export const REFRESH_COOKIE_NAME = 'ng_refresh_token';
export const CSRF_COOKIE_NAME = 'ng_csrf_token';

export interface RegisterResult {
	accessToken: string;
	tokenType: string;
	expiresIn: number;
	account: {
		accountId: string;
		loginIdentifier: string;
		role: string;
		status: string;
	};
	household: {
		householdId: string;
		displayName: string;
		provinceCode: string;
		communeCode: string;
		textScale: string;
		voiceEnabled: boolean;
		notifyWeather: boolean;
		notifyDiagnosis: boolean;
		notifyCapture: boolean;
	};
}

export function uniqueEmail(prefix = 'e2e'): string {
	return `${prefix}-${randomUUID()}@nomogreen.test`;
}

export function uniquePhone(): string {
	return `09${randomInt(10_000_000, 100_000_000)}`;
}

/** Match a backend API response by path/method regardless of localhost vs 127.0.0.1 host. */
export function isApiResponse(response: Response, path: string, method: string): boolean {
	return (
		new URL(response.url()).pathname === `/api/v1${path}` && response.request().method() === method
	);
}

export async function registerAccount(
	request: APIRequestContext,
	overrides: Partial<{
		loginIdentifier: string;
		password: string;
		displayName: string;
		provinceCode: string;
		communeCode: string;
	}> = {},
): Promise<RegisterResult> {
	const payload = {
		loginIdentifier: uniqueEmail(),
		password: 'MatKhau123',
		displayName: 'Nguyễn Thị Lan',
		provinceCode: '01',
		communeCode: '00004',
		...overrides,
	};
	const response = await request.post(`${API_BASE_URL}/auth/register`, { data: payload });
	if (!response.ok()) {
		throw new Error(`register failed (${response.status()}): ${await response.text()}`);
	}
	return (await response.json()) as RegisterResult;
}

export async function loginAccount(
	request: APIRequestContext,
	loginIdentifier: string,
	password = 'MatKhau123',
): Promise<RegisterResult> {
	const response = await request.post(`${API_BASE_URL}/auth/login`, {
		data: { loginIdentifier, password },
	});
	if (!response.ok()) {
		throw new Error(`login failed (${response.status()}): ${await response.text()}`);
	}
	return (await response.json()) as RegisterResult;
}
