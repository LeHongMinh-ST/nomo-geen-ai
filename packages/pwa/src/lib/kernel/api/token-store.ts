import type { HouseholdProfile, SafeAccount } from './types';

export interface AuthSession {
	accessToken: string;
	refreshToken: string;
	account: SafeAccount;
	household: HouseholdProfile;
}

export const AUTH_SESSION_STORAGE_KEY = 'nomogreen-auth-session-v1';

let cached: AuthSession | null = null;
let loaded = false;

function storage(): Storage | null {
	try {
		return typeof window !== 'undefined' ? window.localStorage : null;
	} catch {
		return null;
	}
}

function isObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object';
}

function parseSession(raw: string): AuthSession | null {
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isObject(parsed)) return null;
		const { accessToken, refreshToken, account, household } = parsed;
		if (typeof accessToken !== 'string' || !accessToken) return null;
		if (typeof refreshToken !== 'string' || !refreshToken) return null;
		if (!isObject(account) || typeof account.accountId !== 'string') return null;
		if (!isObject(household) || typeof household.householdId !== 'string') return null;
		return parsed as unknown as AuthSession;
	} catch {
		return null;
	}
}

/** Read the persisted session once per app lifetime; malformed storage is discarded. */
export function loadSession(): AuthSession | null {
	if (loaded) return cached;
	loaded = true;
	const raw = storage()?.getItem(AUTH_SESSION_STORAGE_KEY);
	cached = raw ? parseSession(raw) : null;
	if (raw && !cached) storage()?.removeItem(AUTH_SESSION_STORAGE_KEY);
	return cached;
}

export function saveSession(session: AuthSession): void {
	cached = session;
	loaded = true;
	try {
		storage()?.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
	} catch {
		// Storage blocked/full: session still works for the current tab.
	}
}

export function clearSession(): void {
	cached = null;
	loaded = true;
	try {
		storage()?.removeItem(AUTH_SESSION_STORAGE_KEY);
	} catch {
		// Ignore storage failures on cleanup.
	}
}

export function updateTokens(tokens: { accessToken: string; refreshToken: string }): void {
	const current = loadSession();
	if (!current) return;
	saveSession({ ...current, ...tokens });
}

export function getAccessToken(): string | null {
	return loadSession()?.accessToken ?? null;
}

export function getRefreshToken(): string | null {
	return loadSession()?.refreshToken ?? null;
}
