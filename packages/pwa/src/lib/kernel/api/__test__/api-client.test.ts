// biome-ignore-all lint/suspicious/noDocumentCookie: tests seed the readable CSRF cookie directly.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient, toHouseholdProfile } from '../client';
import { CSRF_COOKIE_NAME, clearCsrfToken, getCsrfToken } from '../csrf';
import { ApiError, apiErrorFromBody, toApiError } from '../errors';
import { clearAccessToken, getAccessToken, setAccessToken } from '../token-store';
import type {
	AuthResponse,
	AuthTokens,
	EvaluateSafetyCheckRequest,
	MeResponse,
	SafetyCheckResponse,
} from '../types';

const BASE_URL = 'http://api.test/api/v1';

const account = {
	accountId: 'acc-1',
	loginIdentifier: '0912345678',
	role: 'FARMER' as const,
	status: 'ACTIVE' as const,
};

const household = {
	householdId: 'hh-1',
	displayName: 'Nguyễn Thị Lan',
	provinceCode: '01',
	communeCode: '00004',
	textScale: 'normal',
	voiceEnabled: true,
	notifyWeather: true,
	notifyDiagnosis: true,
	notifyCapture: true,
	reminderEnabled: true,
	quietHoursStart: null,
	quietHoursEnd: null,
	goals: [],
	sensitiveGroups: [],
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
		clearAccessToken();
		clearCsrfToken();
		document.cookie = `${CSRF_COOKIE_NAME}=; Max-Age=0; path=/`;
		window.localStorage.clear();
		window.sessionStorage.clear();
	});

	it('calls auth endpoints with credentials include and stores access token in memory only', async () => {
		const response: AuthResponse = {
			accessToken: 'access-1',
			tokenType: 'Bearer',
			expiresIn: 900,
			account,
			household,
		};
		const fetchImpl = mockFetch(() => jsonResponse(response));
		const client = createApiClient({ baseUrl: `${BASE_URL}/`, fetchImpl });

		const result = await client.login({ loginIdentifier: '0912345678', password: 'MatKhau123' });

		expect(result).toEqual(response);
		const request = fetchImpl.mock.calls[0][0];
		expect(request.url).toBe(`${BASE_URL}/auth/login`);
		expect(request.method).toBe('POST');
		expect(request.credentials).toBe('include');
		expect(await request.json()).toEqual({
			loginIdentifier: '0912345678',
			password: 'MatKhau123',
		});
		expect(getAccessToken()).toBe('access-1');
		expect(window.localStorage.length).toBe(0);
		expect(window.sessionStorage.length).toBe(0);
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
		expect(getAccessToken()).toBeNull();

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
				communeCode: '00004',
			}),
		).rejects.toMatchObject({ code: 'SOME_NEW_CODE', message: 'Xung đột dữ liệu' });

		const rawFrameworkError = apiErrorFromBody(
			{ statusCode: 404, error: 'Not Found', message: 'Cannot POST /api/v1/admin/auth/login' },
			404,
		);
		expect(rawFrameworkError.message).toBe('Không tìm thấy dữ liệu yêu cầu.');
	});

	it('attaches bearer token and refreshes once via cookie + CSRF header on 401 before retrying', async () => {
		setAccessToken('access-1');
		document.cookie = `${CSRF_COOKIE_NAME}=csrf-1; path=/`;
		const refreshed: AuthTokens = {
			accessToken: 'access-2',
			tokenType: 'Bearer',
			expiresIn: 900,
		};
		const me: MeResponse = { account, household };
		let refreshCalls = 0;
		const seenAuthHeaders: string[] = [];
		const refreshGate = Promise.withResolvers<void>();

		const fetchImpl = mockFetch(async (request) => {
			const url = new URL(request.url);
			if (url.pathname.endsWith('/auth/refresh')) {
				refreshCalls += 1;
				expect(request.method).toBe('POST');
				expect(request.credentials).toBe('include');
				expect(request.headers.get('x-csrf-token')).toBe('csrf-1');
				expect(await request.text()).toBe('');
				await refreshGate.promise;
				return jsonResponse(refreshed);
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
		expect(getAccessToken()).toBe('access-2');
		expect(seenAuthHeaders).toContain('Bearer access-1');
		expect(seenAuthHeaders.filter((header) => header === 'Bearer access-2')).toHaveLength(2);
		expect(window.localStorage.length).toBe(0);
	});

	it('clears the session and reports unauthorized when refresh fails', async () => {
		setAccessToken('access-1');
		document.cookie = `${CSRF_COOKIE_NAME}=csrf-1; path=/`;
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
		expect(getAccessToken()).toBeNull();
		expect(onUnauthorized).toHaveBeenCalledTimes(1);
		expect(window.localStorage.length).toBe(0);
	});

	it('clears the session and reports unauthorized when refresh succeeds but retry is still 401', async () => {
		setAccessToken('access-1');
		document.cookie = `${CSRF_COOKIE_NAME}=csrf-1; path=/`;
		let refreshCalls = 0;
		const fetchImpl = mockFetch((request) => {
			const url = new URL(request.url);
			if (url.pathname.endsWith('/auth/refresh')) {
				refreshCalls += 1;
				return jsonResponse({ accessToken: 'access-2', tokenType: 'Bearer', expiresIn: 900 });
			}
			return jsonResponse({ statusCode: 401, code: 'UNAUTHENTICATED', message: 'expired' }, 401);
		});
		const onUnauthorized = vi.fn();
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl, onUnauthorized });

		await expect(client.me()).rejects.toBeInstanceOf(ApiError);
		expect(refreshCalls).toBe(1);
		expect(getAccessToken()).toBeNull();
		expect(onUnauthorized).toHaveBeenCalledTimes(1);
	});

	it('updateHousehold PATCHes /households/me and returns canonical profile', async () => {
		setAccessToken('access-1');
		const record = {
			id: 'hh-1',
			ownerAccountId: 'acc-1',
			displayName: 'Hộ Mới',
			provinceCode: '79',
			communeCode: '26743',
			textScale: 'normal',
			voiceEnabled: true,
			notifyWeather: true,
			notifyDiagnosis: true,
			notifyCapture: true,
			reminderEnabled: true,
			quietHoursStart: null,
			quietHoursEnd: null,
			goals: ['market_sale'],
			sensitiveGroups: ['children'],
			status: 'ACTIVE',
			createdAt: '2026-12-21T00:00:00.000Z',
			updatedAt: '2026-12-21T00:00:00.000Z',
		};
		const fetchImpl = mockFetch(() => jsonResponse(record));
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });
		const body = {
			displayName: 'Hộ Mới',
			provinceCode: '79',
			communeCode: '26743',
			goals: ['market_sale' as const],
			sensitiveGroups: ['children' as const],
		};

		const result = await client.updateHousehold(body);

		const request = fetchImpl.mock.calls[0][0];
		expect(request.url).toBe(`${BASE_URL}/households/me`);
		expect(request.method).toBe('PATCH');
		expect(await request.json()).toEqual(body);
		expect(result).toMatchObject({
			householdId: 'hh-1',
			displayName: 'Hộ Mới',
			provinceCode: '79',
			communeCode: '26743',
			goals: ['market_sale'],
			sensitiveGroups: ['children'],
		});
	});

	it('recovers a missing CSRF token from /auth/csrf before refreshing the session', async () => {
		const requests: Request[] = [];
		const fetchImpl = mockFetch((request) => {
			requests.push(request);
			const path = new URL(request.url).pathname;
			if (path.endsWith('/auth/csrf')) {
				expect(request.method).toBe('GET');
				expect(request.credentials).toBe('include');
				return jsonResponse({ csrfToken: 'csrf-from-api' });
			}
			if (path.endsWith('/auth/refresh')) {
				if (request.headers.get('x-csrf-token') !== 'csrf-from-api') {
					return jsonResponse(
						{ statusCode: 403, code: 'CSRF_TOKEN_MISSING', message: 'Thiếu mã CSRF.' },
						403,
					);
				}
				return jsonResponse({
					accessToken: 'access-2',
					tokenType: 'Bearer',
					expiresIn: 900,
					csrfToken: 'csrf-rotated',
				});
			}
			return jsonResponse({ statusCode: 404, code: 'NOT_FOUND', message: 'not found' }, 404);
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		const tokens = await client.refresh();

		expect(tokens.accessToken).toBe('access-2');
		expect(getAccessToken()).toBe('access-2');
		expect(getCsrfToken()).toBe('csrf-rotated');
		expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
			'/api/v1/auth/refresh',
			'/api/v1/auth/csrf',
			'/api/v1/auth/refresh',
		]);
		expect(requests[2]?.headers.get('x-csrf-token')).toBe('csrf-from-api');
		expect(window.localStorage.length).toBe(0);
	});

	it('refresh() and logout() send X-CSRF-Token from the csrf cookie and clear memory on logout', async () => {
		document.cookie = `${CSRF_COOKIE_NAME}=csrf-1; path=/`;
		expect(getCsrfToken()).toBe('csrf-1');
		const fetchImpl = mockFetch((request) => {
			if (new URL(request.url).pathname.endsWith('/auth/refresh')) {
				return jsonResponse({ accessToken: 'access-2', tokenType: 'Bearer', expiresIn: 900 });
			}
			return new Response(null, { status: 204 });
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		const tokens = await client.refresh();
		expect(tokens.accessToken).toBe('access-2');
		expect(getAccessToken()).toBe('access-2');

		await client.logout();
		expect(getAccessToken()).toBeNull();
		const requests = fetchImpl.mock.calls.map(([request]) => request);
		expect(requests).toHaveLength(2);
		for (const request of requests) {
			expect(request.headers.get('x-csrf-token')).toBe('csrf-1');
			expect(request.credentials).toBe('include');
		}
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

	it('calls capture endpoints with bearer auth and parses commit/transcript responses', async () => {
		setAccessToken('access-1');
		const session = {
			sessionId: 'sess-1',
			state: 'CONFIRMING',
			draftVersion: 2,
			schemaVersion: 1,
			context: { screen: 'voice' },
			expiresAt: '2026-12-17T13:00:00.000Z',
			discardReason: null,
			assistantQuestion: null,
			options: [],
			drafts: [],
			turns: [],
		};
		const commit = {
			commitId: 'commit-1',
			sessionId: 'sess-1',
			status: 'COMMITTED',
			createdRefs: [],
			idempotencyKey: 'capture-key-1',
			committedAt: '2026-12-17T12:00:00.000Z',
		};
		const requests: Request[] = [];
		const fetchImpl = mockFetch((request) => {
			requests.push(request);
			const path = new URL(request.url).pathname;
			if (path.endsWith('/confirm')) return jsonResponse(commit, 201);
			if (path.endsWith('/cancel')) return jsonResponse({ ...session, state: 'DISCARDED' });
			return jsonResponse(session, 201);
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		expect(await client.createCaptureSession({ screen: 'voice' })).toEqual(session);
		expect(
			await client.submitCaptureTurn('sess-1', { modality: 'TEXT', text: 'trồng cải' }),
		).toEqual(session);
		expect(
			await client.correctCaptureField('sess-1', {
				draftId: 'draft-1',
				path: 'speciesId',
				value: 'Cải ngọt',
				source: 'user_text',
			}),
		).toEqual(session);
		expect(
			await client.confirmCapture('sess-1', {
				draftVersion: 2,
				idempotencyKey: 'capture-key-1',
			}),
		).toEqual(commit);
		expect((await client.cancelCapture('sess-1')).state).toBe('DISCARDED');
		expect(await client.getCaptureSession('sess-1')).toEqual(session);

		expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual(
			[
				'POST /api/v1/capture/sessions',
				'POST /api/v1/capture/sessions/sess-1/turns',
				'POST /api/v1/capture/sessions/sess-1/correct-field',
				'POST /api/v1/capture/sessions/sess-1/confirm',
				'POST /api/v1/capture/sessions/sess-1/cancel',
				'GET /api/v1/capture/sessions/sess-1',
			],
		);
		for (const request of requests) {
			expect(request.headers.get('authorization')).toBe('Bearer access-1');
			expect(request.credentials).toBe('include');
		}
		expect(await requests[3].json()).toEqual({
			draftVersion: 2,
			idempotencyKey: 'capture-key-1',
		});
	});

	it('maps stale confirm conflict to an ApiError with status 409', async () => {
		setAccessToken('access-1');
		const fetchImpl = mockFetch(() =>
			jsonResponse(
				{
					statusCode: 409,
					code: 'DRAFT_VERSION_CONFLICT',
					message: 'Bản nháp đã thay đổi.',
				},
				409,
			),
		);
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		await expect(
			client.confirmCapture('sess-1', { draftVersion: 1, idempotencyKey: 'capture-key-1' }),
		).rejects.toMatchObject({
			name: 'ApiError',
			code: 'DRAFT_VERSION_CONFLICT',
			status: 409,
			message: 'Bản nháp đã thay đổi. Vui lòng xem lại trước khi lưu.',
		});
	});

	it('calls home data endpoints with expected paths, methods and query params', async () => {
		setAccessToken('access-1');
		const requested: Array<{ method: string; path: string; search: string; body: string }> = [];
		const fetchImpl = mockFetch(async (request) => {
			const url = new URL(request.url);
			requested.push({
				method: request.method,
				path: url.pathname,
				search: url.search,
				body: request.method === 'GET' ? '' : await request.text(),
			});
			if (url.pathname.endsWith('/weather/current')) {
				return jsonResponse({
					available: false,
					reason: 'WEATHER_UNAVAILABLE',
					location: { provinceCode: '01', communeCode: '00004' },
					alerts: [],
				});
			}
			if (url.pathname.endsWith('/news/du-bao')) {
				return jsonResponse({
					articleId: 'a1',
					slug: 'du-bao',
					title: 'Bài',
					bodyBlocks: [],
					sources: [],
				});
			}
			if (url.pathname.endsWith('/news')) return jsonResponse([]);
			if (url.pathname.endsWith('/notifications/read-all')) return jsonResponse({ updated: 2 });
			if (url.pathname.endsWith('/notifications') && request.method === 'DELETE') {
				return jsonResponse({ deleted: 2 });
			}
			if (url.pathname.endsWith('/notifications/noti-1/read')) {
				return jsonResponse({ id: 'noti-1', readAt: '2026-12-17T04:00:00.000Z' });
			}
			if (url.pathname.endsWith('/notifications')) {
				return jsonResponse({ items: [], unreadCount: 0 });
			}
			return jsonResponse({});
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		await client.currentWeather();
		await client.listNews({ category: 'THOI_TIET', regionCode: '01', limit: 20 });
		await client.getNews('du-bao');
		await client.listNotifications();
		await client.markNotificationRead('noti-1');
		await client.markAllNotificationsRead();
		await client.deleteAllNotifications('weather');

		expect(requested).toEqual([
			{
				method: 'GET',
				path: '/api/v1/weather/current',
				search: '',
				body: '',
			},
			{
				method: 'GET',
				path: '/api/v1/news',
				search: '?category=THOI_TIET&regionCode=01&limit=20',
				body: '',
			},
			{ method: 'GET', path: '/api/v1/news/du-bao', search: '', body: '' },
			{ method: 'GET', path: '/api/v1/notifications', search: '', body: '' },
			{ method: 'PATCH', path: '/api/v1/notifications/noti-1/read', search: '', body: '' },
			{
				method: 'POST',
				path: '/api/v1/notifications/read-all',
				search: '?tab=all',
				body: '',
			},
			{
				method: 'DELETE',
				path: '/api/v1/notifications',
				search: '?tab=weather',
				body: '',
			},
		]);
	});

	it('posts STANDARDS safety checks with the selected unit and returns the checklist', async () => {
		const responseBody: SafetyCheckResponse = {
			checkId: 'check-1',
			checkType: 'STANDARDS',
			verdict: 'B',
			dataCompleteness: 44,
			reasonCodes: ['STANDARDS_DATA_INCOMPLETE'],
			evidenceRefs: [{ type: 'STANDARDS_CRITERIA', key: 'VIETGAP_INTERNAL', version: 1 }],
			policyVersion: 'safety.mvp1.1',
			rulePackVersion: 'safety-rules.mvp1',
			disclaimer: 'Kết quả checklist nội bộ chỉ mang tính tham khảo, không phải chứng nhận.',
			criteriaKey: 'VIETGAP_INTERNAL',
			criteriaVersion: 1,
			checklist: [
				{
					key: 'PRODUCTION_SITE',
					title: 'Có hồ sơ khu vực sản xuất',
					status: 'Đạt',
					reasonCodes: [],
					evidenceRefs: [{ type: 'SITE', id: 'site-1' }],
				},
				{
					key: 'JOURNAL',
					title: 'Có nhật ký sản xuất trong vụ',
					status: 'Chưa đủ dữ liệu',
					reasonCodes: ['JOURNAL_EMPTY'],
					evidenceRefs: [],
				},
			],
		};
		const fetchImpl = mockFetch(() => jsonResponse(responseBody, 201));
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });
		const body: EvaluateSafetyCheckRequest = {
			checkType: 'STANDARDS',
			unitId: 'unit-1',
			criteriaKey: 'VIETGAP_INTERNAL',
		};

		await expect(client.evaluateSafetyCheck(body)).resolves.toEqual(responseBody);

		const request = fetchImpl.mock.calls[0][0];
		expect(request.url).toBe(`${BASE_URL}/safety/checks`);
		expect(request.method).toBe('POST');
		expect(await request.json()).toEqual(body);
	});

	it('maps raw household records including canonical goals/sensitive groups', () => {
		expect(
			toHouseholdProfile({
				id: 'hh-1',
				displayName: 'Lan',
				provinceCode: '01',
				communeCode: '00004',
				textScale: 'large',
				voiceEnabled: false,
				notifyWeather: true,
				notifyDiagnosis: true,
				notifyCapture: false,
				reminderEnabled: true,
				quietHoursStart: null,
				quietHoursEnd: null,
				goals: ['MARKET_SALE', 'family_food', 'market_sale'],
				sensitiveGroups: ['Children', 'elderly'],
			}),
		).toEqual({
			householdId: 'hh-1',
			displayName: 'Lan',
			provinceCode: '01',
			communeCode: '00004',
			textScale: 'large',
			voiceEnabled: false,
			notifyWeather: true,
			notifyDiagnosis: true,
			notifyCapture: false,
			reminderEnabled: true,
			quietHoursStart: null,
			quietHoursEnd: null,
			goals: ['market_sale', 'family_food'],
			sensitiveGroups: ['children', 'elderly'],
		});
		expect(
			toHouseholdProfile({
				id: 'hh-1',
				displayName: 'Lan',
				provinceCode: '01',
				communeCode: '00004',
				textScale: 'normal',
				voiceEnabled: true,
				notifyWeather: true,
				notifyDiagnosis: true,
				notifyCapture: true,
				reminderEnabled: true,
				quietHoursStart: null,
				quietHoursEnd: null,
				goals: ['organic'],
				sensitiveGroups: 'children',
			}),
		).toMatchObject({
			goals: [],
			sensitiveGroups: [],
		});
	});
});

describe('thông báo lỗi luôn là tiếng Việt', () => {
	it.each([
		[apiErrorFromBody({ code: 'SOME_NEW_CODE', message: 'Something broke' }, 500)],
		[apiErrorFromBody({ code: 'X_CODE', message: ['name must be a string'] }, 400)],
		[apiErrorFromBody({ code: 'X_CODE', message: 'Media phải có purpose CAPTURE_AUDIO' }, 400)],
		[toApiError(new Error('Failed to decode audio'))],
	])('%s', (error) => {
		expect(error.message).toMatch(/[À-ỹ]/);
		expect(error.message).not.toMatch(/broke|must be|CAPTURE_AUDIO|decode/);
	});

	it('giữ nguyên câu tiếng Việt của máy chủ', () => {
		const error = apiErrorFromBody({ code: 'X_CODE', message: 'Gói đã hết hạn.' }, 409);
		expect(error.message).toBe('Gói đã hết hạn.');
	});
});
