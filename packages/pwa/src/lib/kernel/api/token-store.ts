/**
 * Access token lives in memory only. Refresh token is an HttpOnly cookie managed
 * by the backend, so it is never readable or persistable from JS.
 */
let accessToken: string | null = null;

export function getAccessToken(): string | null {
	return accessToken;
}

export function setAccessToken(token: string): void {
	accessToken = token;
}

export function clearAccessToken(): void {
	accessToken = null;
}
