import { ApiError } from '#lib/kernel/api/errors';
import { queryClient } from '#lib/query/client';
import { adminClient } from './admin-client';
import type { AdminUser } from './types';

export const adminState = $state<{ admin: AdminUser | null; ready: boolean }>({
	admin: null,
	ready: false,
});

let initialized = false;

function clearAdminQueryCache(): void {
	queryClient.removeQueries({ queryKey: ['admin'] });
}

async function redirectToAdminLogin(): Promise<void> {
	if (typeof window === 'undefined') return;
	if (window.location.pathname.replace(/\/+$/, '') === '/admin/login') return;
	const [navigation, paths] = await Promise.all([import('$app/navigation'), import('$app/paths')]);
	await navigation.goto(paths.resolve('/admin/login'), { replaceState: true });
}

export function initAdminAuth(): void {
	if (initialized) return;
	initialized = true;
	adminClient.setUnauthorizedHandler(() => {
		adminState.admin = null;
		clearAdminQueryCache();
		void redirectToAdminLogin();
	});
}

export function hasAdminSession(): boolean {
	initAdminAuth();
	return adminState.admin !== null;
}

export async function restoreAdminSession(): Promise<void> {
	initAdminAuth();
	if (adminState.admin) return;
	try {
		await adminClient.refresh();
		const { admin } = await adminClient.me();
		adminState.admin = admin;
	} catch (error) {
		adminState.admin = null;
		if (!(error instanceof ApiError)) {
			// A network failure still leaves the user at the admin login screen.
		}
	} finally {
		adminState.ready = true;
	}
}

export async function loginAdmin(email: string, password: string): Promise<AdminUser> {
	initAdminAuth();
	const result = await adminClient.login({ email, password });
	adminState.admin = result.admin;
	adminState.ready = true;
	return result.admin;
}

export async function logoutAdmin(): Promise<void> {
	initAdminAuth();
	clearAdminQueryCache();
	try {
		await adminClient.logout();
	} finally {
		adminState.admin = null;
		adminState.ready = true;
		clearAdminQueryCache();
	}
}
