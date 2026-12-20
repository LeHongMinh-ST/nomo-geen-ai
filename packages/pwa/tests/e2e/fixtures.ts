import { test as base, expect, type Page } from '@playwright/test';
import { type RegisterResult, registerAccount, uniqueEmail } from './helpers';

export { expect };

/**
 * Authenticated E2E fixture: registers a real account through the browser context's
 * API request (so the context receives the HttpOnly refresh + CSRF cookies), then
 * lets the app restore the session from the refresh cookie on boot.
 * Tests that exercise the logged-out login screen must use @playwright/test directly.
 */
export const test = base.extend<{ page: Page; authSession: RegisterResult }>({
	authSession: async ({ context }, use) => {
		const session = await registerAccount(context.request, {
			loginIdentifier: uniqueEmail('e2e'),
		});
		await use(session);
	},
	page: async ({ page, authSession }, use) => {
		void authSession;
		await page.addInitScript(() => {
			try {
				localStorage.setItem('ng_force_server_asr', '1');
			} catch {
				// Storage can be unavailable for opaque origins.
			}
		});
		await use(page);
	},
});
