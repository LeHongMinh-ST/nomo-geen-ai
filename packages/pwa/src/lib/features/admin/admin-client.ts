import { ApiError, apiErrorFromBody, toApiError } from '#lib/kernel/api/errors';
import { API_BASE_URL } from '$app/env/public';
import type {
	AdminAuthResponse,
	AdminHouseholdDetail,
	AdminHouseholdQuery,
	AdminHouseholdsPage,
	AdminPlan,
	AdminPlanInput,
	AdminSubscriptionItem,
	AdminSubscriptionQuery,
	AdminSubscriptionsPage,
	AdminUser,
} from './types';

const ADMIN_CSRF_COOKIE = 'ng_admin_csrf';
const ADMIN_REFRESH_PATH = '/admin/auth/refresh';

export interface AdminClientOptions {
	baseUrl: string;
	fetchImpl?: (request: Request) => Promise<Response>;
}

export interface AdminClient {
	setUnauthorizedHandler(handler?: () => void): void;
	login(body: { email: string; password: string }): Promise<AdminAuthResponse>;
	refresh(): Promise<{ accessToken: string; csrfToken?: string }>;
	logout(): Promise<void>;
	me(): Promise<{ admin: AdminUser }>;
	listPlans(): Promise<AdminPlan[]>;
	createPlan(body: AdminPlanInput): Promise<AdminPlan>;
	updatePlan(id: string, body: Partial<Omit<AdminPlanInput, 'code'>>): Promise<AdminPlan>;
	listSubscriptions(query: AdminSubscriptionQuery): Promise<AdminSubscriptionsPage>;
	approveSubscription(
		id: string,
		body: {
			planId: string;
			months: number;
			priceVnd: number;
			amountVnd: number;
			note?: string;
		},
	): Promise<AdminSubscriptionItem>;
	rejectSubscription(id: string, body: { note: string }): Promise<AdminSubscriptionItem>;
	cancelSubscription(id: string, body: { note: string }): Promise<AdminSubscriptionItem>;
	listHouseholds(query: AdminHouseholdQuery): Promise<AdminHouseholdsPage>;
	getHousehold(id: string): Promise<AdminHouseholdDetail>;
	assignSubscription(
		householdId: string,
		body: {
			planId: string;
			months: number;
			amountVnd: number;
			note?: string;
			startsOn?: string;
			mode?: 'CUSTOM' | 'EXTEND';
		},
	): Promise<AdminSubscriptionItem>;
}

function queryString(params: Record<string, string | number | undefined>): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === '') continue;
		search.set(key, String(value));
	}
	const text = search.toString();
	return text ? `?${text}` : '';
}

function readAdminCsrfCookie(): string | null {
	if (typeof document === 'undefined') return null;
	const prefix = `${ADMIN_CSRF_COOKIE}=`;
	const entry = document.cookie
		.split(';')
		.map((part) => part.trim())
		.find((part) => part.startsWith(prefix));
	if (!entry) return null;
	const raw = entry.slice(prefix.length);
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
}

export function createAdminClient(options: AdminClientOptions): AdminClient {
	const baseUrl = options.baseUrl.replace(/\/+$/, '');
	const fetchImpl = options.fetchImpl ?? ((request) => globalThis.fetch(request));
	let accessToken: string | null = null;
	let csrfToken: string | null = null;
	let refreshInFlight: Promise<{ accessToken: string; csrfToken?: string }> | null = null;
	let unauthorizedHandler: (() => void) | undefined;

	function readCsrf(): string | null {
		return csrfToken ?? readAdminCsrfCookie();
	}

	async function fetchCsrf(): Promise<string | null> {
		try {
			const response = await fetchImpl(
				new Request(`${baseUrl}/admin/auth/csrf`, {
					method: 'GET',
					credentials: 'include',
					cache: 'no-store',
				}),
			);
			if (!response.ok) return null;
			const data = (await response.json()) as { csrfToken?: unknown };
			if (typeof data.csrfToken === 'string' && data.csrfToken) {
				csrfToken = data.csrfToken;
				return data.csrfToken;
			}
			return null;
		} catch {
			return null;
		}
	}

	async function parseError(response: Response): Promise<ApiError> {
		let body: unknown;
		try {
			body = await response.json();
		} catch {
			body = undefined;
		}
		return apiErrorFromBody(body, response.status);
	}

	async function readJson<T>(response: Response): Promise<T> {
		if (!response.ok) throw await parseError(response);
		if (response.status === 204) return undefined as T;
		return (await response.json()) as T;
	}

	function send(path: string, init: RequestInit = {}): Promise<Response> {
		const headers = new Headers(init.headers);
		if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
		try {
			return fetchImpl(
				new Request(`${baseUrl}${path}`, {
					...init,
					headers,
					credentials: 'include',
				}),
			);
		} catch (error) {
			return Promise.reject(toApiError(error));
		}
	}

	async function csrfPost(path: string): Promise<Response> {
		let response = await send(path, {
			method: 'POST',
			headers: { 'x-csrf-token': readCsrf() ?? '' },
		});
		if (response.status === 403) {
			const recovered = await fetchCsrf();
			if (recovered) {
				response = await send(path, {
					method: 'POST',
					headers: { 'x-csrf-token': recovered },
				});
			}
		}
		return response;
	}

	async function refresh(): Promise<{ accessToken: string; csrfToken?: string }> {
		if (refreshInFlight) return refreshInFlight;
		refreshInFlight = (async () => {
			const response = await csrfPost(ADMIN_REFRESH_PATH);
			const data = await readJson<{ accessToken?: unknown; csrfToken?: unknown }>(response);
			if (typeof data.accessToken !== 'string' || !data.accessToken) {
				throw new ApiError('INVALID_REFRESH_RESPONSE', 'Không thể khôi phục phiên quản trị.', 0);
			}
			accessToken = data.accessToken;
			if (typeof data.csrfToken === 'string' && data.csrfToken) {
				csrfToken = data.csrfToken;
			}
			return {
				accessToken: data.accessToken,
				...(typeof data.csrfToken === 'string' ? { csrfToken: data.csrfToken } : {}),
			};
		})().finally(() => {
			refreshInFlight = null;
		});
		return refreshInFlight;
	}

	async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
		const attempt = async () => {
			let response: Response;
			try {
				response = await send(path, init);
			} catch (error) {
				throw toApiError(error);
			}
			if (response.status !== 401 || path.startsWith('/admin/auth/')) {
				return response;
			}
			try {
				await refresh();
			} catch (error) {
				const apiError = toApiError(error);
				if (apiError.status === 401) {
					accessToken = null;
					unauthorizedHandler?.();
				}
				throw apiError;
			}
			response = await send(path, init);
			if (response.status === 401) {
				accessToken = null;
				unauthorizedHandler?.();
			}
			return response;
		};
		return readJson<T>(await attempt());
	}

	return {
		setUnauthorizedHandler(handler?: () => void) {
			unauthorizedHandler = handler;
		},
		async login(body) {
			let response: Response;
			try {
				response = await fetchImpl(
					new Request(`${baseUrl}/admin/auth/login`, {
						method: 'POST',
						credentials: 'include',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify(body),
					}),
				);
			} catch (error) {
				throw toApiError(error);
			}
			const data = await readJson<AdminAuthResponse>(response);
			accessToken = data.accessToken;
			csrfToken = data.csrfToken;
			return data;
		},
		refresh,
		async logout() {
			try {
				const response = await csrfPost('/admin/auth/logout');
				if (!response.ok) throw await parseError(response);
			} finally {
				accessToken = null;
				csrfToken = null;
			}
		},
		me() {
			return request<{ admin: AdminUser }>('/admin/auth/me');
		},
		listPlans() {
			return request<AdminPlan[]>('/admin/plans');
		},
		createPlan(body) {
			return request<AdminPlan>('/admin/plans', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body),
			});
		},
		updatePlan(id, body) {
			return request<AdminPlan>(`/admin/plans/${encodeURIComponent(id)}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body),
			});
		},
		listSubscriptions(query) {
			return request<AdminSubscriptionsPage>(
				`/admin/subscriptions${queryString({
					view: query.view,
					planId: query.planId,
					search: query.search,
					page: query.page,
					limit: query.limit,
				})}`,
			);
		},
		approveSubscription(id, body) {
			return request<AdminSubscriptionItem>(
				`/admin/subscriptions/${encodeURIComponent(id)}/approve`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(body),
				},
			);
		},
		rejectSubscription(id, body) {
			return request<AdminSubscriptionItem>(
				`/admin/subscriptions/${encodeURIComponent(id)}/reject`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(body),
				},
			);
		},
		cancelSubscription(id, body) {
			return request<AdminSubscriptionItem>(
				`/admin/subscriptions/${encodeURIComponent(id)}/cancel`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(body),
				},
			);
		},
		listHouseholds(query) {
			return request<AdminHouseholdsPage>(
				`/admin/households${queryString({
					search: query.search,
					page: query.page,
					limit: query.limit,
				})}`,
			);
		},
		getHousehold(id) {
			return request<AdminHouseholdDetail>(`/admin/households/${encodeURIComponent(id)}`);
		},
		assignSubscription(householdId, body) {
			return request<AdminSubscriptionItem>(
				`/admin/households/${encodeURIComponent(householdId)}/subscriptions`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(body),
				},
			);
		},
	};
}

export const adminClient = createAdminClient({ baseUrl: API_BASE_URL });
