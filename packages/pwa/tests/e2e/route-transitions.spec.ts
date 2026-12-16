import { expect, type Page, test } from '@playwright/test';

type TransitionWindow = Window & { __routeTransitions?: string[] };

function installTransitionRecorder(page: Page) {
	return page.addInitScript(() => {
		const events: string[] = [];
		(window as TransitionWindow).__routeTransitions = events;

		const original = document.startViewTransition?.bind(document);
		if (!original) return;

		document.startViewTransition = ((options?: Parameters<Document['startViewTransition']>[0]) => {
			events.push(`start:${document.documentElement.dataset.navDirection ?? 'none'}`);
			const transition = original(options);
			transition.finished.then(
				() => events.push('finished'),
				() => events.push('finished'),
			);
			return transition;
		}) as Document['startViewTransition'];
	});
}

function recordedEvents(page: Page): Promise<string[]> {
	return page.evaluate(() => (window as TransitionWindow).__routeTransitions ?? []);
}

test.describe('Native-like route transitions', () => {
	test('forward and browser-back navigations use directional View Transitions', async ({
		page,
	}) => {
		await installTransitionRecorder(page);
		await page.goto('/home');
		await expect(page.getByRole('heading', { level: 1, name: 'NomoGreen AI' })).toBeVisible();

		await page.getByRole('link', { name: 'Xem Design System' }).click();
		await expect(page).toHaveURL(/\/design-system$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Design System v2' })).toBeVisible();
		await expect.poll(() => recordedEvents(page)).toEqual(['start:forward', 'finished']);

		await page.goBack();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('heading', { level: 1, name: 'NomoGreen AI' })).toBeVisible();
		await expect
			.poll(() => recordedEvents(page))
			.toEqual(['start:forward', 'finished', 'start:back', 'finished']);
	});

	test('reduced motion skips View Transitions but still navigates', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await installTransitionRecorder(page);
		await page.goto('/home');

		await page.getByRole('link', { name: 'Xem Design System' }).click();
		await expect(page).toHaveURL(/\/design-system$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Design System v2' })).toBeVisible();
		expect(await recordedEvents(page)).toEqual([]);
	});
});
