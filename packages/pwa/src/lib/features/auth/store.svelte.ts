import {
	ApiError,
	type AuthSession,
	api,
	clearAccessToken,
	type HouseholdProfile,
	type RegisterRequest,
	toHouseholdProfile,
	type UpdatePreferencesRequest,
} from '#lib/kernel/api';
import { clearQueryCache } from '#lib/query/session-cache';
import { authRoutes } from './constants';

export const authState = $state<{ session: AuthSession | null }>({ session: null });

let initialized = false;
let restoreCompleted = false;
let restoreInFlight: Promise<void> | null = null;

function persist(session: AuthSession | null): void {
	// Any session boundary (login/logout/401/restore) invalidates household-scoped server state.
	clearQueryCache();
	authState.session = session;
	if (!session) clearAccessToken();
}

function applyServerProfile(patch: Partial<AuthSession>): void {
	const current = authState.session;
	if (!current) return;
	authState.session = { ...current, ...patch };
}

function deviceLabel(): string | undefined {
	if (typeof navigator === 'undefined') return undefined;
	const label = navigator.userAgent.trim();
	return label ? label.slice(0, 120) : undefined;
}

async function redirectToLogin(): Promise<void> {
	if (typeof window === 'undefined') return;
	const path = window.location.pathname.replace(/\/+$/, '') || '/';
	if (path === authRoutes.login || path === authRoutes.register) return;
	// Runtime-only SvelteKit modules: auth route guards may be evaluated during server build analysis.
	const [navigation, paths] = await Promise.all([import('$app/navigation'), import('$app/paths')]);
	await navigation.goto(paths.resolve(authRoutes.login), { replaceState: true });
}

/** Wire the unrefreshable-401 redirect; session data lives only in memory. */
export function initAuth(): void {
	if (initialized) return;
	initialized = true;
	api.setUnauthorizedHandler(() => {
		persist(null);
		void redirectToLogin();
	});
}

export function hasSession(): boolean {
	initAuth();
	return authState.session !== null;
}

async function fetchHouseholdProfile(): Promise<HouseholdProfile> {
	const { household } = await api.getHousehold();
	return toHouseholdProfile(household);
}

async function syncHousehold(): Promise<HouseholdProfile> {
	const profile = await fetchHouseholdProfile();
	applyServerProfile({ household: profile });
	return profile;
}

/**
 * Restore session from the HttpOnly refresh cookie on app open.
 * Access token stays in memory; no token is read from localStorage/sessionStorage.
 */
export async function restoreSession(): Promise<void> {
	initAuth();
	if (restoreInFlight) return restoreInFlight;
	if (restoreCompleted) return;
	restoreInFlight = (async () => {
		try {
			await api.refresh();
			const me = await api.me();
			const household = await fetchHouseholdProfile();
			persist({ account: me.account, household });
			restoreCompleted = true;
		} catch (error) {
			persist(null);
			// Definitive auth rejection stops retrying; network/5xx errors allow a later attempt.
			restoreCompleted =
				error instanceof ApiError && (error.status === 401 || error.status === 403);
		} finally {
			restoreInFlight = null;
		}
	})();
	return restoreInFlight;
}

export async function login(loginIdentifier: string, password: string): Promise<void> {
	initAuth();
	const result = await api.login({ loginIdentifier, password, deviceLabel: deviceLabel() });
	persist({ account: result.account, household: result.household });
	try {
		await syncHousehold();
	} catch (error) {
		persist(null);
		throw error;
	}
}

export async function register(input: RegisterRequest): Promise<void> {
	initAuth();
	const result = await api.register({ ...input, deviceLabel: deviceLabel() });
	persist({ account: result.account, household: result.household });
	try {
		await syncHousehold();
	} catch (error) {
		persist(null);
		throw error;
	}
}

export async function logout(): Promise<void> {
	initAuth();
	try {
		await api.logout();
	} catch {
		// Local logout must succeed even when the network/session is already gone.
	} finally {
		persist(null);
	}
}

export async function updatePreferences(
	patch: UpdatePreferencesRequest,
): Promise<HouseholdProfile> {
	initAuth();
	const household = await api.updatePreferences(patch);
	applyServerProfile({ household });
	return household;
}
