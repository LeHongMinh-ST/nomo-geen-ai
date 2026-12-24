import { redirect } from '@sveltejs/kit';
import { hasAdminSession, restoreAdminSession } from '#lib/features/admin';

export const ssr = false;
export const prerender = false;

export async function load({ url }: { url: URL }) {
	const path = url.pathname.replace(/\/+$/, '') || '/';
	if (path === '/admin/login') return {};
	await restoreAdminSession();
	if (!hasAdminSession()) redirect(307, '/admin/login');
	return {};
}
