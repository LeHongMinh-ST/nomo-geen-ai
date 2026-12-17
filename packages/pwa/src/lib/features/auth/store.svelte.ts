import {
	type AuthSession,
	api,
	clearSession,
	type HouseholdProfile,
	loadSession,
	type RegisterRequest,
	saveSession,
	toHouseholdProfile,
	type UpdatePreferencesRequest,
} from '#lib/kernel/api';
import { authRoutes } from './constants';

export const authState = $state<{ session: AuthSession | null }>({ session: null });

let initialized = false;
let restoreInFlight: Promise<void> | null = null;

function persist(session: AuthSession | null): void {
	authState.session = session;
	if (session) saveSession(session);
	else clearSession();
}

/** Update cached account/household while keeping any tokens refreshed by the API client. */
function applyServerProfile(patch: Partial<AuthSession>): void {
	const current = authState.session;
	if (!current) return;
	const stored = loadSession();
	const tokens =
		stored && stored.account.accountId === current.account.accountId
			? { accessToken: stored.accessToken, refreshToken: stored.refreshToken }
			: { accessToken: current.accessToken, refreshToken: current.refreshToken };
	persist({ ...current, ...tokens, ...patch });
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

/** Load the persisted session once and wire the unrefreshable-401 redirect. */
export function initAuth(): void {
	if (initialized) return;
	initialized = true;
	authState.session = loadSession();
	api.setUnauthorizedHandler(() => {
		persist(null);
		void redirectToLogin();
	});
}

export function hasSession(): boolean {
	initAuth();
	return authState.session !== null;
}

async function syncHousehold(): Promise<HouseholdProfile> {
	const { household } = await api.getHousehold();
	const profile = toHouseholdProfile(household);
	applyServerProfile({ household: profile });
	return profile;
}

/** Validate a stored session with the backend; keeps cached data on network errors. */
export async function restoreSession(): Promise<void> {
	initAuth();
	if (!authState.session) return;
	if (restoreInFlight) return restoreInFlight;
	restoreInFlight = (async () => {
		try {
			const me = await api.me();
			applyServerProfile(
				me.household ? { account: me.account, household: me.household } : { account: me.account },
			);
			await syncHousehold();
		} catch {
			// 401 refresh failures already clear the session and redirect from the client handler.
			// Transient network errors leave the cached session usable.
		} finally {
			restoreInFlight = null;
		}
	})();
	return restoreInFlight;
}

export async function login(loginIdentifier: string, password: string): Promise<void> {
	initAuth();
	const result = await api.login({ loginIdentifier, password, deviceLabel: deviceLabel() });
	persist({
		accessToken: result.accessToken,
		refreshToken: result.refreshToken,
		account: result.account,
		household: result.household,
	});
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
	persist({
		accessToken: result.accessToken,
		refreshToken: result.refreshToken,
		account: result.account,
		household: result.household,
	});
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
		if (authState.session) await api.logout();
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
