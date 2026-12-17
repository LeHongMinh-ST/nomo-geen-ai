import { redirect } from '@sveltejs/kit';
import { authRoutes, hasSession, restoreSession } from '#lib/features/auth';

export const ssr = false;
export const prerender = false;

const PUBLIC_PATHS = new Set(['/', authRoutes.login, authRoutes.register, '/design-system']);

/** Guard app screens; protected routes restore the cookie session before rendering. */
export async function load({ url }: { url: URL }) {
	const path = url.pathname.replace(/\/+$/, '') || '/';
	if (!PUBLIC_PATHS.has(path)) {
		await restoreSession();
		if (!hasSession()) redirect(307, authRoutes.login);
	}
	return {};
}
