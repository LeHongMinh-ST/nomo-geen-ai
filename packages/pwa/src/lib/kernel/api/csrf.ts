export const CSRF_COOKIE_NAME = 'ng_csrf_token';

/** Read the non-HttpOnly double-submit CSRF cookie set by the backend. */
export function getCsrfToken(): string | null {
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
