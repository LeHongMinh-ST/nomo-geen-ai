import { redirect } from '@sveltejs/kit';
import { authRoutes, hasSession } from '#lib/features/auth';

export const ssr = false;
export const prerender = false;

const PUBLIC_PATHS = new Set(['/', authRoutes.login, authRoutes.register, '/design-system']);

/** Guard every app screen; public entry points stay reachable while logged out. */
export function load({ url }: { url: URL }) {
	hasSession();
	const path = url.pathname.replace(/\/+$/, '') || '/';
	if (!PUBLIC_PATHS.has(path) && !hasSession()) redirect(307, authRoutes.login);
	return {};
}
