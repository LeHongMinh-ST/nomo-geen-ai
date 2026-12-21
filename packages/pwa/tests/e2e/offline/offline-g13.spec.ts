import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { ingestWeather, isApiResponse, registerAccount, uniqueEmail } from '../helpers';

async function prepareOfflineReload(page: Page): Promise<void> {
	await page.evaluate(() => navigator.serviceWorker.ready);
	const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
	if (!controlled) await page.reload();
	await expect
		.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
		.toBe(true);
}

async function readStoredStore(
	page: Page,
	storeName: 'outbox' | 'cache',
): Promise<Array<Record<string, unknown>>> {
	return page
		.evaluate(async (name) => {
			const opened = Promise.withResolvers<IDBDatabase>();
			const request = indexedDB.open('nomogreen-pwa');
			request.onsuccess = () => opened.resolve(request.result);
			request.onerror = () => opened.reject(request.error);
			const db = await opened.promise;
			try {
				if (!db.objectStoreNames.contains(name)) return [];
				const loaded = Promise.withResolvers<Array<Record<string, unknown>>>();
				const transaction = db.transaction(name, 'readonly');
				const rows = transaction.objectStore(name).getAll();
				rows.onsuccess = () => loaded.resolve(rows.result as Array<Record<string, unknown>>);
				rows.onerror = () => loaded.reject(rows.error);
				return await loaded.promise;
			} finally {
				db.close();
			}
		}, storeName)
		.catch(() => []);
}

test.describe('Offline G-13 — giao diện cũ và cache hồ sơ theo hộ', () => {
	test.beforeEach(async ({ request }) => {
		await ingestWeather(request, {
			provinceCode: '01',
			communeCode: '00004',
			source: 'e2e-offline-weather',
			current: {
				temperature_2m: 24.5,
				relative_humidity_2m: 78,
				precipitation: 0.2,
				wind_speed_10m: 6.1,
			},
		});
	});

	test('tắt mạng vẫn mở lại /farm từ cache hồ sơ và giữ banner offline trong flow', async ({
		page,
		context,
	}) => {
		const farmProfilePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.goto('/farm');
		expect((await farmProfilePromise).status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect
			.poll(() => readStoredStore(page, 'cache').then((rows) => rows.length))
			.toBeGreaterThan(0);
		await prepareOfflineReload(page);

		await context.setOffline(true);
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Dữ liệu đã lưu').first()).toBeVisible();
		await expect(page.getByText('Đang offline').first()).toBeVisible();
		await context.setOffline(false);
	});

	test('banner offline nằm trong flow: bấm được Quay lại ở /farm và Thông báo ở Home cũ', async ({
		page,
		context,
	}) => {
		await page.goto('/farm');
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await prepareOfflineReload(page);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();

		await context.setOffline(true);
		await expect(page.getByText('Đang offline').first()).toBeVisible();
		const back = page.getByRole('button', { name: 'Quay lại' });
		const backBox = await back.boundingBox();
		expect(backBox).not.toBeNull();
		if (!backBox) throw new Error('Missing Quay lại button box');
		const backHit = await page.evaluate(
			({ x, y }) =>
				document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label') ?? null,
			{ x: backBox.x + backBox.width / 2, y: backBox.y + backBox.height / 2 },
		);
		expect(backHit).toBe('Quay lại');
		await back.click();
		await expect(page).toHaveURL(/\/home$/);

		await context.setOffline(false);
		await page.goto('/home');
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		await prepareOfflineReload(page);
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		await context.setOffline(true);
		await expect(page.getByText('Đang offline').first()).toBeVisible();
		const notifications = page.getByRole('button', { name: /^Thông báo/ });
		const notificationsBox = await notifications.boundingBox();
		expect(notificationsBox).not.toBeNull();
		if (!notificationsBox) throw new Error('Missing notifications button box');
		const notificationsHit = await page.evaluate(
			({ x, y }) =>
				document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label') ?? null,
			{
				x: notificationsBox.x + notificationsBox.width / 2,
				y: notificationsBox.y + notificationsBox.height / 2,
			},
		);
		expect(notificationsHit).toMatch(/^Thông báo/);
		await notifications.click();
		await expect(page).toHaveURL(/\/notifications$/);
	});

	test('logout xoá cache và hộ B không thấy dữ liệu cache của hộ A', async ({
		page,
		authSession,
	}) => {
		const householdA = authSession.household.householdId;
		const householdB = `Hộ B ${randomUUID().slice(0, 8)}`;

		const profileA = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.goto('/farm');
		expect((await profileA).status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect
			.poll(() => readStoredStore(page, 'cache').then((rows) => rows.length))
			.toBeGreaterThan(0);
		const cacheA = await readStoredStore(page, 'cache');
		expect(cacheA.every((entry) => String(entry.key).includes(`household:${householdA}:`))).toBe(
			true,
		);

		await page.goto('/profile');
		await page.getByRole('button', { name: 'Đăng xuất' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Đăng xuất' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect.poll(() => readStoredStore(page, 'cache').then((rows) => rows.length)).toBe(0);

		const sessionB = await registerAccount(page.request, {
			loginIdentifier: uniqueEmail('offline-g13-b'),
			displayName: householdB,
		});
		expect(sessionB.household.householdId).not.toBe(householdA);

		const profileB = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.goto('/farm');
		expect((await profileB).status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect
			.poll(() => readStoredStore(page, 'cache').then((rows) => rows.length))
			.toBeGreaterThan(0);
		const cacheB = await readStoredStore(page, 'cache');
		expect(
			cacheB.every((entry) =>
				String(entry.key).includes(`household:${sessionB.household.householdId}:`),
			),
		).toBe(true);
		expect(cacheB.some((entry) => String(entry.key).includes(householdA))).toBe(false);
	});
});
