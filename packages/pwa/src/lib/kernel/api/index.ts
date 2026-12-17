import { API_BASE_URL } from '$app/env/public';
import { createApiClient } from './client';

/** Shared API client wired to the runtime backend URL. */
export const api = createApiClient({ baseUrl: API_BASE_URL });

export { type ApiClient, createApiClient, toHouseholdProfile } from './client';
export { ApiError, apiErrorMessage, toApiError } from './errors';
export {
	AUTH_SESSION_STORAGE_KEY,
	type AuthSession,
	clearSession,
	getAccessToken,
	getRefreshToken,
	loadSession,
	saveSession,
	updateTokens,
} from './token-store';
export type {
	AccountRole,
	AccountStatus,
	AuthResponse,
	AuthTokens,
	HouseholdProfile,
	HouseholdRecord,
	HouseholdResponse,
	LoginRequest,
	MeResponse,
	RegisterRequest,
	SafeAccount,
	UpdatePreferencesRequest,
} from './types';
