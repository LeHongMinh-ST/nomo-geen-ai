import { redirect } from '@sveltejs/kit';
import { authRoutes, hasSession, restoreSession } from '#lib/features/auth';
import { hasSeenOnboarding, markOnboardingSeen } from '#lib/features/onboarding';

export const ssr = false;
export const prerender = false;

const PUBLIC_PATHS = new Set([authRoutes.login, authRoutes.register, '/design-system']);
const HOME_PATH = '/home';

/** Restore cookie session on app open; guard protected screens when logged out. */
export async function load({ url }: { url: URL }) {
	const path = url.pathname.replace(/\/+$/, '') || '/';
	if (path === '/admin' || path.startsWith('/admin/')) return {};
	if (path === '/') {
		await restoreSession();
		if (hasSession()) {
			markOnboardingSeen();
			redirect(307, HOME_PATH);
		}
		if (hasSeenOnboarding()) redirect(307, authRoutes.login);
		return {};
	}
	if (!PUBLIC_PATHS.has(path)) {
		await restoreSession();
		if (!hasSession()) redirect(307, authRoutes.login);
	}
	return {};
}
