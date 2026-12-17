import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { API_BASE_URL } from './helpers';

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

		await context.setOffline(false);
		await expect(page.getByRole('heading', { name: 'Đã lưu vào nhật ký' })).toBeVisible({
			timeout: 15_000,
		});
		await expect
			.poll(async () => (await listFarmEvents(request, token)).length, { timeout: 10_000 })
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
			.poll(async () => (await listFarmEvents(request, token)).length, { timeout: 10_000 })
			.toBe(1);
	});
});
