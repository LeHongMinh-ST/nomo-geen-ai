export const CSRF_COOKIE_NAME = 'ng_csrf_token';

/**
 * Latest CSRF token returned by the API, kept in memory. Cross-subdomain
 * deployments may not expose the CSRF cookie to document.cookie; the token
 * also arrives in login/refresh responses and can be fetched from /auth/csrf.
 */
let csrfToken: string | null = null;

function readCsrfCookie(): string | null {
	if (typeof document === 'undefined') return null;
	const prefix = `${CSRF_COOKIE_NAME}=`;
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

/** Read the double-submit CSRF token: memory first, then readable cookie. */
export function getCsrfToken(): string | null {
	return csrfToken ?? readCsrfCookie();
}

export function setCsrfToken(token: string | null): void {
	csrfToken = token;
}

export function clearCsrfToken(): void {
	csrfToken = null;
}
