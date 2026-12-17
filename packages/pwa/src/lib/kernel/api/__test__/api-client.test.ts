import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient, toHouseholdProfile } from '../client';
import { ApiError } from '../errors';
import {
	AUTH_SESSION_STORAGE_KEY,
	type AuthSession,
	clearSession,
	loadSession,
	saveSession,
} from '../token-store';
import type { AuthResponse, AuthTokens, MeResponse } from '../types';

const BASE_URL = 'http://api.test/api/v1';

const sessionFixture: AuthSession = {
	accessToken: 'access-1',
	refreshToken: 'refresh-1',
	account: {
		accountId: 'acc-1',
		loginIdentifier: '0912345678',
		role: 'FARMER',
		status: 'ACTIVE',
	},
	household: {
		householdId: 'hh-1',
		displayName: 'Nguyễn Thị Lan',
		provinceCode: '01',
		communeCode: '00001',
		textScale: 'normal',
		voiceEnabled: true,
		notifyWeather: true,
		notifyDiagnosis: true,
		notifyCapture: true,
	},
};

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function mockFetch(handler: (request: Request) => Response | Promise<Response>) {
	return vi.fn((request: Request) => Promise.resolve(handler(request)));
}

describe('API client', () => {
	beforeEach(() => {
		window.localStorage.clear();
		clearSession();
	});

	it('calls auth endpoints, sends JSON body and unwraps data', async () => {
		const response: AuthResponse = {
			accessToken: 'access-1',
			refreshToken: 'refresh-1',
			tokenType: 'Bearer',
			expiresIn: 900,
			account: sessionFixture.account,
			household: sessionFixture.household,
		};
		const fetchImpl = mockFetch(() => jsonResponse(response));
		const client = createApiClient({ baseUrl: `${BASE_URL}/`, fetchImpl });

		const result = await client.login({ loginIdentifier: '0912345678', password: 'MatKhau123' });

		expect(result).toEqual(response);
		const request = fetchImpl.mock.calls[0][0];
		expect(request.url).toBe(`${BASE_URL}/auth/login`);
		expect(request.method).toBe('POST');
		expect(await request.json()).toEqual({
			loginIdentifier: '0912345678',
			password: 'MatKhau123',
		});
	});

	it('maps backend { code, message } errors to UI messages', async () => {
		const fetchImpl = mockFetch(() =>
			jsonResponse(
				{
					statusCode: 401,
					code: 'INVALID_CREDENTIALS',
					message: 'Sai thông tin đăng nhập',
				},
				401,
			),
		);
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		await expect(
			client.login({ loginIdentifier: '0912345678', password: 'wrong' }),
		).rejects.toMatchObject({
			name: 'ApiError',
			code: 'INVALID_CREDENTIALS',
			status: 401,
			message: 'Số điện thoại/email hoặc mật khẩu không đúng.',
		});

		const unknownCodeFetch = mockFetch(() =>
			jsonResponse({ statusCode: 409, code: 'SOME_NEW_CODE', message: 'Xung đột dữ liệu' }, 409),
		);
		const unknownClient = createApiClient({ baseUrl: BASE_URL, fetchImpl: unknownCodeFetch });
		await expect(
			unknownClient.register({
				loginIdentifier: 'a@b.c',
				password: 'MatKhau123',
				displayName: 'A',
				provinceCode: '01',
				communeCode: '00001',
			}),
		).rejects.toMatchObject({ code: 'SOME_NEW_CODE', message: 'Xung đột dữ liệu' });
	});

	it('attaches bearer token and refreshes once on 401 before retrying', async () => {
		saveSession(sessionFixture);
		const refreshTokens: AuthTokens = {
			accessToken: 'access-2',
			refreshToken: 'refresh-2',
			tokenType: 'Bearer',
			expiresIn: 900,
		};
		const me: MeResponse = { account: sessionFixture.account, household: sessionFixture.household };
		let refreshCalls = 0;
		const seenAuthHeaders: string[] = [];
		const refreshGate = Promise.withResolvers<void>();

		const fetchImpl = mockFetch(async (request) => {
			const url = new URL(request.url);
			if (url.pathname.endsWith('/auth/refresh')) {
				refreshCalls += 1;
				expect(await request.json()).toEqual({ refreshToken: 'refresh-1' });
				await refreshGate.promise;
				return jsonResponse(refreshTokens);
			}
			const auth = request.headers.get('authorization') ?? '';
			seenAuthHeaders.push(auth);
			if (auth === 'Bearer access-2') return jsonResponse(me);
			return jsonResponse({ statusCode: 401, code: 'UNAUTHENTICATED', message: 'expired' }, 401);
		});
		const onUnauthorized = vi.fn();
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl, onUnauthorized });

		const pending = Promise.all([client.me(), client.me()]);
		// Let both initial 401 responses land before releasing the single refresh request.
		await Promise.resolve();
		await Promise.resolve();
		await Promise.resolve();
		refreshGate.resolve();
		const [first, second] = await pending;

		expect(first).toEqual(me);
		expect(second).toEqual(me);
		expect(refreshCalls).toBe(1);
		expect(onUnauthorized).not.toHaveBeenCalled();
		expect(loadSession()).toMatchObject({
			accessToken: 'access-2',
			refreshToken: 'refresh-2',
		});
		expect(seenAuthHeaders).toContain('Bearer access-1');
		expect(seenAuthHeaders.filter((header) => header === 'Bearer access-2')).toHaveLength(2);
	});

	it('clears the session and reports unauthorized when refresh fails', async () => {
		saveSession(sessionFixture);
		const fetchImpl = mockFetch((request) => {
			const url = new URL(request.url);
			if (url.pathname.endsWith('/auth/refresh')) {
				return jsonResponse(
					{ statusCode: 401, code: 'INVALID_REFRESH_TOKEN', message: 'expired' },
					401,
				);
			}
			return jsonResponse({ statusCode: 401, code: 'UNAUTHENTICATED', message: 'expired' }, 401);
		});
		const onUnauthorized = vi.fn();
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl, onUnauthorized });

		await expect(client.getHousehold()).rejects.toBeInstanceOf(ApiError);
		expect(loadSession()).toBeNull();
		expect(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
		expect(onUnauthorized).toHaveBeenCalledTimes(1);
	});

	it('does not refresh public login failures and maps network errors', async () => {
		const refreshCalls = vi.fn();
		const fetchImpl = mockFetch((request) => {
			if (new URL(request.url).pathname.endsWith('/auth/refresh')) {
				refreshCalls();
				return jsonResponse({});
			}
			throw new TypeError('Failed to fetch');
		});
		const onUnauthorized = vi.fn();
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl, onUnauthorized });

		await expect(
			client.login({ loginIdentifier: '0912345678', password: 'wrong' }),
		).rejects.toMatchObject({
			code: 'NETWORK_ERROR',
			message: 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.',
		});
		expect(refreshCalls).not.toHaveBeenCalled();
		expect(onUnauthorized).not.toHaveBeenCalled();
	});

	it('persists a valid session to storage and discards malformed data', async () => {
		saveSession(sessionFixture);
		expect(JSON.parse(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY) ?? '')).toEqual(
			sessionFixture,
		);

		// Dynamic imports intentionally re-evaluate the module to exercise storage hydration.
		vi.resetModules();
		const fresh = await import('../token-store');
		expect(fresh.loadSession()).toEqual(sessionFixture);

		window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, '{"accessToken":123}');
		vi.resetModules();
		const malformed = await import('../token-store');
		expect(malformed.loadSession()).toBeNull();
		expect(window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
	});

	it('maps raw household records including preferences', () => {
		expect(
			toHouseholdProfile({
				id: 'hh-1',
				displayName: 'Lan',
				provinceCode: '01',
				communeCode: '00001',
				textScale: 'large',
				voiceEnabled: false,
				notifyWeather: true,
				notifyDiagnosis: true,
				notifyCapture: false,
			}),
		).toEqual({
			householdId: 'hh-1',
			displayName: 'Lan',
			provinceCode: '01',
			communeCode: '00001',
			textScale: 'large',
			voiceEnabled: false,
			notifyWeather: true,
			notifyDiagnosis: true,
			notifyCapture: false,
		});
	});
});
