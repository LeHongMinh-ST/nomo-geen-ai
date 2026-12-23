import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

/** Real touch input, so the browser applies its own scrolling and cancelling rules. */
async function drag(page: Page, dx: number, dy: number): Promise<void> {
	const client = await page.context().newCDPSession(page);
	const from = { x: 195, y: 260 };
	await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
	for (let step = 1; step <= 8; step += 1) {
		await client.send('Input.dispatchTouchEvent', {
			type: 'touchMove',
			touchPoints: [{ x: from.x + (dx * step) / 8, y: from.y + (dy * step) / 8 }],
		});
	}
	await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await client.detach();
}

function countRequests(page: Page, path: string): () => number {
	let count = 0;
	page.on('request', (request) => {
		if (request.method() === 'GET' && new URL(request.url()).pathname === `/api/v1${path}`) {
			count += 1;
		}
	});
	return () => count;
}

test.describe('Kéo xuống để tải lại', () => {
	for (const [route, path] of [
		['/home', '/weather/current'],
		['/weather', '/weather/current'],
		['/history', '/diagnosis/cases'],
		['/notifications', '/notifications'],
		['/farm', '/farm-records/profile'],
		['/farm?view=care', '/farm-records/profile'],
	] as const) {
		test(`${route} tải lại dữ liệu mà không tải lại trang`, async ({ page }) => {
			const requests = countRequests(page, path);
			await page.goto(route);
			await expect.poll(requests).toBeGreaterThan(0);
			await page.waitForLoadState('networkidle');
			await page.evaluate(() => {
				(window as Window & { __samePage?: boolean }).__samePage = true;
			});
			const before = requests();

			// Too short, and sideways: nothing reloads.
			await drag(page, 0, 60);
			await drag(page, 150, 40);
			await page.waitForTimeout(400);
			expect(requests()).toBe(before);

			await drag(page, 0, 220);
			await expect(page.getByText('Đang tải lại…')).toBeAttached();
			await expect.poll(requests).toBe(before + 1);
			await expect(page.getByText('Đang tải lại…')).not.toBeAttached();
			expect(
				await page.evaluate(() => (window as Window & { __samePage?: boolean }).__samePage),
			).toBe(true);
		});
	}

	test('đang cuộn giữa trang thì kéo xuống chỉ cuộn lên', async ({ page }) => {
		const requests = countRequests(page, '/weather/current');
		await page.goto('/home');
		await expect.poll(requests).toBeGreaterThan(0);
		await page.waitForLoadState('networkidle');
		const before = requests();
		await page.locator('main').evaluate((main) => main.scrollTo(0, 300));
		await drag(page, 0, 220);
		await page.waitForTimeout(400);
		expect(requests()).toBe(before);
		expect(await page.locator('main').evaluate((main) => main.scrollTop)).toBeLessThan(300);
	});
});
