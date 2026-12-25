import {
	ApiError,
	type AuthSession,
	api,
	clearAccessToken,
	type HouseholdProfile,
	normalizeHouseholdProfile,
	type RegisterRequest,
	toHouseholdProfile,
	type UpdatePreferencesRequest,
} from '#lib/kernel/api';
// Deep module import avoids a cycle: app-outbox -> auth -> offline/index -> app-outbox.
import { clearOutboxForSession, resumeOutboxForSession } from '#lib/offline/outbox-session';
import { detachPushSubscriptionFromServer, syncPushSubscription } from '#lib/pwa/push';
import { clearQueryCache, registerOfflineCacheHouseholdScope } from '#lib/query/session-cache';
import { authRoutes } from './routes';

const SESSION_CACHE_KEY = 'nomogreen.session-profile';

export const authState = $state<{ session: AuthSession | null; planActive: boolean }>({
	session: null,
	planActive: false,
});
registerOfflineCacheHouseholdScope(() => authState.session?.household.householdId ?? null);

let initialized = false;
let restoreCompleted = false;
let needsOnlineRevalidate = false;
let restoreInFlight: Promise<void> | null = null;

interface CachedSession {
	session: AuthSession;
	planActive: boolean;
}

function cacheSession(session: AuthSession | null, planActive = false): void {
	if (typeof localStorage === 'undefined') return;
	try {
		if (session) {
			// Only non-secret profile fields; tokens stay in memory / HttpOnly cookie.
			localStorage.setItem(
				SESSION_CACHE_KEY,
				JSON.stringify({
					account: session.account,
					household: session.household,
					planActive,
				}),
			);
		} else {
			localStorage.removeItem(SESSION_CACHE_KEY);
		}
	} catch {
		// Storage may be unavailable (private mode/quota); online auth still works.
	}
}

function readCachedSession(): CachedSession | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(SESSION_CACHE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as (Partial<AuthSession> & { planActive?: unknown }) | null;
		if (
			!parsed?.account ||
			typeof parsed.account.accountId !== 'string' ||
			!parsed.household ||
			typeof parsed.household.householdId !== 'string'
		) {
			return null;
		}
		return {
			session: {
				account: parsed.account,
				household: normalizeHouseholdProfile(parsed.household),
			},
			planActive: parsed.planActive === true,
		};
	} catch {
		return null;
	}
}

function sameScope(left: AuthSession, right: AuthSession): boolean {
	return (
		left.account.accountId === right.account.accountId &&
		left.household.householdId === right.household.householdId
	);
}

function persist(session: AuthSession | null, planActive = false): void {
	const previous = authState.session;
	// Clear household-scoped cache only on a real session boundary, not on a
	// same-household online revalidation that must keep active queries alive.
	if (!(previous && session && sameScope(previous, session))) {
		clearQueryCache();
	}
	authState.session = session;
	authState.planActive = session ? planActive : false;
	cacheSession(session, authState.planActive);
	if (!session) clearAccessToken();
}

function setPlanActive(planActive: boolean): void {
	authState.planActive = planActive;
	if (authState.session) cacheSession(authState.session, planActive);
}

function applyServerProfile(patch: Partial<AuthSession>): void {
	const current = authState.session;
	if (!current) return;
	const next = { ...current, ...patch };
	authState.session = next;
	cacheSession(next, authState.planActive);
}

async function adoptSession(session: AuthSession, planActive = false): Promise<void> {
	const normalized: AuthSession = {
		...session,
		household: normalizeHouseholdProfile(session.household),
	};
	const previous = authState.session;
	if (previous && !sameScope(previous, normalized)) {
		await clearOutboxForSession();
	}
	needsOnlineRevalidate = false;
	persist(normalized, planActive);
	resumeOutboxForSession();
	void syncPushSubscription();
}

async function loadPlanActive(): Promise<boolean> {
	const billing = await api.getBillingMe();
	return billing.subscription !== null;
}

async function resolvePlanActive(): Promise<boolean> {
	return loadPlanActive().catch((error) => {
		if (error instanceof ApiError && error.status === 401) throw error;
		return false;
	});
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
		needsOnlineRevalidate = false;
		persist(null);
		void clearOutboxForSession();
		void redirectToLogin();
	});
}

export function hasSession(): boolean {
	initAuth();
	return authState.session !== null;
}

/** True when the household has an admin-activated paid subscription. */
export function hasPlanAccess(): boolean {
	initAuth();
	return authState.session !== null && authState.planActive;
}

/** Re-read the active plan from the server (used on the pending activation screen). */
export async function refreshPlanAccess(): Promise<boolean> {
	initAuth();
	if (!authState.session) return false;
	const planActive = await loadPlanActive();
	setPlanActive(planActive);
	return planActive;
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

/** Refresh the cached household profile from GET /households/me. */
export async function refreshHousehold(): Promise<HouseholdProfile> {
	initAuth();
	return syncHousehold();
}

/**
 * Restore session from the HttpOnly refresh cookie on app open.
 * Access token stays in memory; no token is read from localStorage/sessionStorage.
 * When offline, fall back to the cached non-secret profile so queued offline work
 * remains visible until the network returns and API calls refresh the token.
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
			const planActive = await resolvePlanActive();
			needsOnlineRevalidate = false;
			persist({ account: me.account, household }, planActive);
			restoreCompleted = true;
			resumeOutboxForSession();
		} catch (error) {
			const rejected = error instanceof ApiError && error.status === 401;
			if (rejected) {
				needsOnlineRevalidate = false;
				persist(null);
				await clearOutboxForSession();
				restoreCompleted = true;
				return;
			}
			const cached = readCachedSession();
			if (cached) {
				needsOnlineRevalidate = true;
				persist(cached.session, cached.planActive);
				resumeOutboxForSession();
			} else {
				needsOnlineRevalidate = false;
				persist(null);
			}
			// Network/5xx errors allow a later online restore attempt.
			restoreCompleted = false;
		} finally {
			restoreInFlight = null;
		}
	})();
	return restoreInFlight;
}

export async function revalidateSession(): Promise<void> {
	initAuth();
	if (!authState.session || !needsOnlineRevalidate) return;
	await restoreSession();
}

export async function login(loginIdentifier: string, password: string): Promise<void> {
	initAuth();
	const result = await api.login({ loginIdentifier, password, deviceLabel: deviceLabel() });
	await adoptSession({ account: result.account, household: result.household });
	try {
		await syncHousehold();
		setPlanActive(await resolvePlanActive());
		restoreCompleted = true;
	} catch (error) {
		persist(null);
		throw error;
	}
}

export async function register(input: RegisterRequest): Promise<void> {
	initAuth();
	const result = await api.register({ ...input, deviceLabel: deviceLabel() });
	await adoptSession({ account: result.account, household: result.household });
	try {
		await syncHousehold();
		setPlanActive(false);
		restoreCompleted = true;
	} catch (error) {
		persist(null);
		throw error;
	}
}

export async function logout(): Promise<void> {
	initAuth();
	try {
		await detachPushSubscriptionFromServer().catch(() => undefined);
		await api.logout();
	} catch {
		// Local logout must succeed even when the network/session is already gone.
	} finally {
		needsOnlineRevalidate = false;
		restoreCompleted = false;
		persist(null);
		await clearOutboxForSession();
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
