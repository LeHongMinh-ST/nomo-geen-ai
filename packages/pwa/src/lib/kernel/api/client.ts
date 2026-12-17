import createClient from 'openapi-fetch';
import { ApiError, apiErrorFromBody, toApiError } from './errors';
import { clearSession, getAccessToken, getRefreshToken, updateTokens } from './token-store';
import type {
	AuthResponse,
	AuthTokens,
	HouseholdProfile,
	HouseholdResponse,
	LoginRequest,
	MeResponse,
	paths,
	RegisterRequest,
	UpdatePreferencesRequest,
} from './types';

const NON_REFRESHABLE_PATHS = ['/auth/login', '/auth/register', '/auth/refresh'];

export interface ApiClientOptions {
	baseUrl: string;
	/** Injectable fetch for unit tests; defaults to globalThis.fetch. */
	fetchImpl?: (request: Request) => Promise<Response>;
	onUnauthorized?: () => void;
}

export interface ApiClient {
	setUnauthorizedHandler(handler?: () => void): void;
	refresh(refreshToken: string): Promise<AuthTokens>;
	login(body: LoginRequest): Promise<AuthResponse>;
	register(body: RegisterRequest): Promise<AuthResponse>;
	logout(): Promise<void>;
	me(): Promise<MeResponse>;
	getHousehold(): Promise<HouseholdResponse>;
	updatePreferences(body: UpdatePreferencesRequest): Promise<HouseholdProfile>;
}

type ApiResult<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

async function unwrap<T>(promise: ApiResult<T>): Promise<T> {
	let result: { data?: T; error?: unknown; response: Response };
	try {
		result = await promise;
	} catch (error) {
		throw toApiError(error);
	}
	if (result.error !== undefined || !result.response.ok) {
		throw apiErrorFromBody(result.error, result.response.status);
	}
	return result.data as T;
}

/** Map raw Prisma household to the client-facing profile shape. */
export function toHouseholdProfile(record: HouseholdRecordLike): HouseholdProfile {
	return {
		householdId: record.id,
		displayName: record.displayName,
		provinceCode: record.provinceCode,
		communeCode: record.communeCode,
		textScale: record.textScale,
		voiceEnabled: record.voiceEnabled,
		notifyWeather: record.notifyWeather,
		notifyDiagnosis: record.notifyDiagnosis,
		notifyCapture: record.notifyCapture,
	};
}

interface HouseholdRecordLike {
	id: string;
	displayName: string;
	provinceCode: string;
	communeCode: string;
	textScale: string;
	voiceEnabled: boolean;
	notifyWeather: boolean;
	notifyDiagnosis: boolean;
	notifyCapture: boolean;
}

export function createApiClient({
	baseUrl: rawBaseUrl,
	fetchImpl = (request) => globalThis.fetch(request),
	onUnauthorized,
}: ApiClientOptions): ApiClient {
	const baseUrl = rawBaseUrl.replace(/\/+$/, '');
	let unauthorizedHandler = onUnauthorized;
	let refreshInFlight: Promise<boolean> | null = null;

	async function refreshTokens(): Promise<boolean> {
		if (refreshInFlight) return refreshInFlight;
		const refreshToken = getRefreshToken();
		if (!refreshToken) return false;
		refreshInFlight = (async () => {
			try {
				const response = await fetchImpl(
					new Request(`${baseUrl}/auth/refresh`, {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ refreshToken }),
					}),
				);
				if (!response.ok) return false;
				const data = (await response.json()) as Partial<AuthTokens>;
				if (typeof data.accessToken !== 'string' || typeof data.refreshToken !== 'string') {
					return false;
				}
				updateTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
				return true;
			} catch {
				return false;
			} finally {
				refreshInFlight = null;
			}
		})();
		return refreshInFlight;
	}

	function withAuth(request: Request, token: string | null): Request {
		if (token) request.headers.set('authorization', `Bearer ${token}`);
		return request;
	}

	async function apiFetch(request: Request): Promise<Response> {
		const pathname = new URL(request.url).pathname;
		const skipRefresh = NON_REFRESHABLE_PATHS.some((path) => pathname.endsWith(path));
		const retryTemplate = request.clone();
		withAuth(request, getAccessToken());

		let response: Response;
		try {
			response = await fetchImpl(request);
		} catch (error) {
			throw toApiError(error);
		}

		if (response.status !== 401 || skipRefresh) return response;

		if (await refreshTokens()) {
			const retry = retryTemplate;
			withAuth(retry, getAccessToken());
			try {
				return await fetchImpl(retry);
			} catch (error) {
				throw toApiError(error);
			}
		}

		clearSession();
		unauthorizedHandler?.();
		return response;
	}

	const client = createClient<paths>({ baseUrl, fetch: apiFetch });

	return {
		setUnauthorizedHandler(handler?: () => void) {
			unauthorizedHandler = handler;
		},
		refresh(refreshToken: string): Promise<AuthTokens> {
			return unwrap(client.POST('/auth/refresh', { body: { refreshToken } }));
		},
		login(body: LoginRequest): Promise<AuthResponse> {
			return unwrap(client.POST('/auth/login', { body }));
		},
		register(body: RegisterRequest): Promise<AuthResponse> {
			return unwrap(client.POST('/auth/register', { body }));
		},
		async logout(): Promise<void> {
			await unwrap(client.POST('/auth/logout'));
		},
		me(): Promise<MeResponse> {
			return unwrap(client.GET('/auth/me'));
		},
		async getHousehold(): Promise<HouseholdResponse> {
			const response = await unwrap(client.GET('/households/me'));
			return { ...response, household: { ...response.household } };
		},
		async updatePreferences(body: UpdatePreferencesRequest): Promise<HouseholdProfile> {
			const record = await unwrap(client.PATCH('/households/me/preferences', { body }));
			return toHouseholdProfile(record);
		},
	};
}

export { ApiError };
