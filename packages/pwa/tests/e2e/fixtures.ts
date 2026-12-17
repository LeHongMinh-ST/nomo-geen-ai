import { test as base, expect, type Page } from '@playwright/test';
import { registerAccount, SESSION_STORAGE_KEY, type StoredSession, uniqueEmail } from './helpers';

export { expect };

/**
 * Authenticated E2E fixture: registers a real account against the running backend,
 * then seeds the persisted session into localStorage before the app boots.
 * Tests that exercise the logged-out login screen must use @playwright/test directly.
 */
export const test = base.extend<{ page: Page; authSession: StoredSession }>({
	authSession: async ({ request }, use) => {
		const session = await registerAccount(request, {
			loginIdentifier: uniqueEmail('e2e'),
		});
		await use(session);
	},
	page: async ({ page, authSession }, use) => {
		await page.addInitScript(
			({ key, session }) => {
				if (window.sessionStorage.getItem('__nomo_e2e_auth_seeded')) return;
				window.sessionStorage.setItem('__nomo_e2e_auth_seeded', '1');
				if (!window.localStorage.getItem(key)) {
					window.localStorage.setItem(key, JSON.stringify(session));
				}
			},
			{ key: SESSION_STORAGE_KEY, session: authSession },
		);
		await use(page);
	},
});
