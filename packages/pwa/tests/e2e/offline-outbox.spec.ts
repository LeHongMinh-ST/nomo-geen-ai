import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { API_BASE_URL, registerAccount, uniqueEmail } from './helpers';

async function prepareOfflineReload(page: Page): Promise<void> {
	await page.evaluate(() => navigator.serviceWorker.ready);
	const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
	if (!controlled) await page.reload();
	await expect
		.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
		.toBe(true);
}

async function readStoredOutbox(page: Page): Promise<Array<Record<string, unknown>>> {
	return page
		.evaluate(async () => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open('nomogreen-pwa');
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			try {
				return await new Promise<Array<Record<string, unknown>>>((resolve, reject) => {
					const transaction = db.transaction('outbox', 'readonly');
					const request = transaction.objectStore('outbox').getAll();
					request.onsuccess = () => resolve(request.result as Array<Record<string, unknown>>);
					request.onerror = () => reject(request.error);
				});
			} finally {
				db.close();
			}
		})
		.catch(() => []);
}

async function listFarmEvents(
	request: APIRequestContext,
	token: string,
): Promise<Array<Record<string, unknown>>> {
	const response = await request.get(`${API_BASE_URL}/farm-records/events`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as Array<Record<string, unknown>>;
}

async function openTyping(page: Page) {
	const input = page.getByRole('textbox', { name: 'Nhập điều cô muốn nói' });
	if (!(await input.isVisible())) {
		await page.getByRole('button', { name: 'Gõ chữ thay vì nói' }).click();
	}
	await expect(input).toBeVisible();
	return input;
}

test.describe('Offline outbox cho capture', () => {
	test('xác nhận offline không commit, mở mạng tự đồng bộ đúng 1 lần, reload vẫn đúng', async ({
		page,
		context,
		request,
		authSession,
	}) => {
		const token = authSession.accessToken;
		await page.goto('/voice');
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		await prepareOfflineReload(page);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();

		const input = await openTyping(page);
		await input.fill('Hôm nay tôi vừa trồng 1 luống rau cải');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByText('Bạn muốn trồng loại cây nào?')).toBeVisible();
		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();

		const confirmRequests: string[] = [];
		page.on('request', (requestEvent) => {
			if (
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(requestEvent.url()).pathname)
			) {
				confirmRequests.push(requestEvent.url());
			}
		});

		await context.setOffline(true);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('Chưa lưu — đang chờ mạng').first()).toBeVisible();
		await expect(page.getByText('Lưu bản nháp').first()).toBeVisible();
		await expect(page.getByText('1 mục')).toBeVisible();

		// Bấm lại khi vẫn offline không được tạo thêm mục hay gọi API.
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('1 mục')).toBeVisible();
		expect(confirmRequests).toHaveLength(0);
		expect(await listFarmEvents(request, token)).toHaveLength(0);

		// Reload while still offline: cached profile + persisted outbox must restore the queued confirm.
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Chưa lưu — đang chờ mạng').first()).toBeVisible();
		await expect(page.getByText('Lưu bản nháp').first()).toBeVisible();
		await expect(page.getByText('1 mục')).toBeVisible();
		expect(confirmRequests).toHaveLength(0);
		expect(await listFarmEvents(request, token)).toHaveLength(0);

		await context.setOffline(false);
		await expect(page.getByRole('heading', { name: 'Đã lưu vào nhật ký' })).toBeVisible({
			timeout: 15_000,
		});
		await expect
			.poll(async () => (await listFarmEvents(request, token)).length, {
				timeout: 10_000,
			})
			.toBe(1);
		expect(confirmRequests).toHaveLength(1);

		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		await expect(page.getByText('Lưu bản nháp')).toHaveCount(0);
		expect(await listFarmEvents(request, token)).toHaveLength(1);
	});

	test('nhập chữ offline vào outbox, online drain tạo nháp và chỉ commit sau khi xác nhận', async ({
		page,
		context,
		request,
		authSession,
	}) => {
		const token = authSession.accessToken;
		await page.goto('/voice');
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();

		await context.setOffline(true);
		const input = await openTyping(page);
		await input.fill('Hôm nay tôi vừa trồng 1 luống rau cải');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();

		await expect(page.getByText('Chưa lưu — đang chờ mạng').first()).toBeVisible();
		await expect(page.getByText('Ghi chú bằng chữ').first()).toBeVisible();
		expect(await listFarmEvents(request, token)).toHaveLength(0);

		await context.setOffline(false);
		await expect(page.getByText('Bạn muốn trồng loại cây nào?')).toBeVisible({
			timeout: 15_000,
		});
		expect(await listFarmEvents(request, token)).toHaveLength(0);

		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByRole('heading', { name: 'Đã lưu vào nhật ký' })).toBeVisible({
			timeout: 15_000,
		});
		await expect
			.poll(async () => (await listFarmEvents(request, token)).length, {
				timeout: 10_000,
			})
			.toBe(1);
	});

	test('hai lượt nhập chữ offline reload vẫn giữ queue và dùng chung một capture session khi online', async ({
		page,
		context,
		request,
		authSession,
	}) => {
		const token = authSession.accessToken;
		await page.goto('/voice');
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		await prepareOfflineReload(page);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();

		const sessionCreates: string[] = [];
		const turnRequests: string[] = [];
		page.on('request', (requestEvent) => {
			const pathname = new URL(requestEvent.url()).pathname;
			if (requestEvent.method() === 'POST' && pathname === '/api/v1/capture/sessions') {
				sessionCreates.push(pathname);
			}
			if (
				requestEvent.method() === 'POST' &&
				/\/api\/v1\/capture\/sessions\/[^/]+\/turns$/.test(pathname)
			) {
				turnRequests.push(pathname);
			}
		});

		await context.setOffline(true);
		const input = await openTyping(page);
		await input.fill('Hôm nay tôi vừa trồng 1 luống rau cải');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByText('1 mục')).toBeVisible();
		await input.fill('Cải ngọt');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByText('2 mục')).toBeVisible();

		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Ghi chú bằng chữ').first()).toBeVisible();
		await expect(page.getByText('2 mục')).toBeVisible();
		expect(sessionCreates).toHaveLength(0);
		expect(turnRequests).toHaveLength(0);

		await context.setOffline(false);
		await expect.poll(() => turnRequests.length, { timeout: 15_000 }).toBe(2);
		expect(sessionCreates).toHaveLength(1);
		expect(new Set(turnRequests.map((path) => path.split('/')[5])).size).toBe(1);
		await expect(page.getByText('Đang chờ mạng').first()).toHaveCount(0);
		expect(await listFarmEvents(request, token)).toHaveLength(0);
	});

	test('logout hộ A xoá outbox, hộ B không thấy và không gọi API cho item hộ A', async ({
		page,
		context,
		request,
		authSession,
	}) => {
		const tokenA = authSession.accessToken;
		const emailB = uniqueEmail('offline-switch-b');
		const sessionB = await registerAccount(request, {
			loginIdentifier: emailB,
			displayName: 'Hộ B offline',
		});

		await page.goto('/voice');
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		await prepareOfflineReload(page);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();

		const input = await openTyping(page);
		await input.fill('Hôm nay tôi vừa trồng 1 luống rau cải');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByText('Bạn muốn trồng loại cây nào?')).toBeVisible();
		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();

		const confirmRequests: string[] = [];
		page.on('request', (requestEvent) => {
			if (
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(requestEvent.url()).pathname)
			) {
				confirmRequests.push(requestEvent.url());
			}
		});

		await context.setOffline(true);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('Chưa lưu — đang chờ mạng').first()).toBeVisible();
		await expect(page.getByText('1 mục')).toBeVisible();
		expect(await readStoredOutbox(page)).toHaveLength(1);

		await page.goto('/profile');
		await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
		await page.getByRole('button', { name: 'Đăng xuất' }).click();
		await expect(page.getByRole('alertdialog')).toBeVisible();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Đăng xuất' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect.poll(() => readStoredOutbox(page), { timeout: 10_000 }).toHaveLength(0);
		expect(confirmRequests).toHaveLength(0);
		expect(await listFarmEvents(request, tokenA)).toHaveLength(0);

		await context.setOffline(false);
		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill(emailB);
		await page.getByLabel('Mật khẩu', { exact: true }).fill('MatKhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page).toHaveURL(/\/home$/);
		await page.goto('/voice');
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		await expect(page.getByText('Lưu bản nháp')).toHaveCount(0);
		await expect(page.getByText('Đang chờ mạng', { exact: true })).toHaveCount(0);
		await expect(page.getByText('1 mục')).toHaveCount(0);
		expect(confirmRequests).toHaveLength(0);
		expect(await listFarmEvents(request, tokenA)).toHaveLength(0);
		expect(await listFarmEvents(request, sessionB.accessToken)).toHaveLength(0);
	});
});
