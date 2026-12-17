import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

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
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();

		await page.getByRole('link', { name: 'Nói', exact: true }).click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		await expect.poll(() => recordedEvents(page)).toEqual(['start:forward', 'finished']);

		await page.goBack();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();
		await expect
			.poll(() => recordedEvents(page))
			.toEqual(['start:forward', 'finished', 'start:back', 'finished']);
	});

	test('in-app back controls traverse history and animate backward', async ({ page }) => {
		await installTransitionRecorder(page);
		await page.goto('/home');
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();

		await page.getByRole('link', { name: 'Nói', exact: true }).click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect.poll(() => recordedEvents(page)).toEqual(['start:forward', 'finished']);

		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();
		await expect
			.poll(() => recordedEvents(page))
			.toEqual(['start:forward', 'finished', 'start:back', 'finished']);
	});

	test('back control opened directly falls back to home with backward animation', async ({
		page,
	}) => {
		await installTransitionRecorder(page);
		await page.goto('/voice');
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();

		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect.poll(() => recordedEvents(page)).toEqual(['start:back', 'finished']);
	});

	test('top-level bottom navigation switches without a screen transition', async ({ page }) => {
		await installTransitionRecorder(page);
		await page.goto('/home');
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();

		const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
		await nav.getByRole('button', { name: 'Chuyên gia' }).click();
		await expect(page).toHaveURL(/\/expert$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hỏi đáp chuyên gia' })).toBeVisible();

		await nav.getByRole('button', { name: 'Trang chủ' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();
		expect(await recordedEvents(page)).toEqual([]);
	});

	test('reduced motion skips View Transitions but still navigates', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await installTransitionRecorder(page);
		await page.goto('/home');

		await page.getByRole('link', { name: 'Nói', exact: true }).click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		expect(await recordedEvents(page)).toEqual([]);
	});
});
