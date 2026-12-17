import createClient from 'openapi-fetch';
import { getCsrfToken } from './csrf';
import { ApiError, apiErrorFromBody, toApiError } from './errors';
import { clearAccessToken, getAccessToken, setAccessToken } from './token-store';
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
const CSRF_PATHS = ['/auth/refresh', '/auth/logout'];

export interface ApiClientOptions {
	baseUrl: string;
	/** Injectable fetch for unit tests; defaults to globalThis.fetch. */
	fetchImpl?: (request: Request) => Promise<Response>;
	onUnauthorized?: () => void;
}

export interface ApiClient {
	setUnauthorizedHandler(handler?: () => void): void;
	refresh(): Promise<AuthTokens>;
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

	function csrfHeaders(): Record<string, string> {
		const csrfToken = getCsrfToken();
		return csrfToken ? { 'x-csrf-token': csrfToken } : {};
	}

	async function refreshAccessToken(): Promise<boolean> {
		if (refreshInFlight) return refreshInFlight;
		refreshInFlight = (async () => {
			try {
				const response = await fetchImpl(
					new Request(`${baseUrl}/auth/refresh`, {
						method: 'POST',
						credentials: 'include',
						headers: csrfHeaders(),
					}),
				);
				if (!response.ok) return false;
				const data = (await response.json()) as Partial<AuthTokens>;
				if (typeof data.accessToken !== 'string' || !data.accessToken) return false;
				setAccessToken(data.accessToken);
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

	function withCsrf(request: Request): Request {
		if (request.method !== 'POST') return request;
		const pathname = new URL(request.url).pathname;
		if (!CSRF_PATHS.some((path) => pathname.endsWith(path))) return request;
		const token = getCsrfToken();
		if (token) request.headers.set('x-csrf-token', token);
		return request;
	}

	async function apiFetch(request: Request): Promise<Response> {
		const pathname = new URL(request.url).pathname;
		const skipRefresh = NON_REFRESHABLE_PATHS.some((path) => pathname.endsWith(path));
		const retryTemplate = request.clone();
		withAuth(request, getAccessToken());
		withCsrf(request);

		let response: Response;
		try {
			response = await fetchImpl(request);
		} catch (error) {
			throw toApiError(error);
		}

		if (response.status !== 401 || skipRefresh) return response;

		if (await refreshAccessToken()) {
			const retry = withCsrf(withAuth(retryTemplate, getAccessToken()));
			let retryResponse: Response;
			try {
				retryResponse = await fetchImpl(retry);
			} catch (error) {
				throw toApiError(error);
			}
			if (retryResponse.status === 401) {
				clearAccessToken();
				unauthorizedHandler?.();
			}
			return retryResponse;
		}

		clearAccessToken();
		unauthorizedHandler?.();
		return response;
	}

	const client = createClient<paths>({
		baseUrl,
		fetch: apiFetch,
		credentials: 'include',
	});

	return {
		setUnauthorizedHandler(handler?: () => void) {
			unauthorizedHandler = handler;
		},
		async refresh(): Promise<AuthTokens> {
			try {
				const tokens = await unwrap(client.POST('/auth/refresh'));
				setAccessToken(tokens.accessToken);
				return tokens;
			} catch (error) {
				clearAccessToken();
				throw error;
			}
		},
		async login(body: LoginRequest): Promise<AuthResponse> {
			const result = await unwrap(client.POST('/auth/login', { body }));
			setAccessToken(result.accessToken);
			return result;
		},
		async register(body: RegisterRequest): Promise<AuthResponse> {
			const result = await unwrap(client.POST('/auth/register', { body }));
			setAccessToken(result.accessToken);
			return result;
		},
		async logout(): Promise<void> {
			try {
				await unwrap(client.POST('/auth/logout'));
			} finally {
				clearAccessToken();
			}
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
