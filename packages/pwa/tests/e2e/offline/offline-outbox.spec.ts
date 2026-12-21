import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
	API_BASE_URL,
	isApiResponse,
	openVoiceAssistant,
	registerAccount,
	sendAssistantMessage,
	uniqueEmail,
} from '../helpers';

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

async function createProposal(page: Page): Promise<void> {
	await openVoiceAssistant(page);
	const sent = await sendAssistantMessage(
		page,
		'Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2',
	);
	expect(sent.body.kind).toBe('PROPOSAL');
	await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
}

test.describe('Offline outbox cho hội thoại /voice', () => {
	test('xác nhận offline không commit, mở mạng tự đồng bộ đúng 1 lần', async ({
		page,
		context,
		request,
		authSession,
	}) => {
		const token = authSession.accessToken;
		await createProposal(page);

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
		await expect
			.poll(async () => (await readStoredOutbox(page)).length, { timeout: 10_000 })
			.toBe(1);
		expect(confirmRequests).toHaveLength(0);
		expect(await listFarmEvents(request, token)).toHaveLength(0);

		await context.setOffline(false);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible({ timeout: 15_000 });
		await expect
			.poll(async () => (await listFarmEvents(request, token)).length, { timeout: 10_000 })
			.toBe(1);
		expect(confirmRequests).toHaveLength(1);
		await expect
			.poll(async () => (await readStoredOutbox(page)).length, { timeout: 10_000 })
			.toBe(0);
	});

	test('gửi câu hỏi offline báo lỗi, có mạng bấm Thử lại mới tạo đề xuất và chỉ commit sau xác nhận', async ({
		page,
		context,
		request,
		authSession,
	}) => {
		const token = authSession.accessToken;
		await openVoiceAssistant(page);
		await context.setOffline(true);
		await page.getByRole('button', { name: 'Gõ câu hỏi' }).click();
		await page
			.getByRole('textbox', { name: 'Câu hỏi cho trợ lý AI' })
			.fill('Hôm nay tôi vừa trồng 1 luống rau cải');
		await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).first().click();

		await expect(page.getByText('Chưa gửi được')).toBeVisible();
		await expect(page.getByRole('alert').getByRole('button', { name: 'Thử lại' })).toBeVisible();
		expect(await listFarmEvents(request, token)).toHaveLength(0);

		await context.setOffline(false);
		const retryPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/assistant/messages', 'POST'),
		);
		await page.getByRole('alert').getByRole('button', { name: 'Thử lại' }).click();
		const retryResponse = await retryPromise;
		expect(retryResponse.status()).toBe(200);
		expect((await retryResponse.json()).kind).toBe('CLARIFY');
		await expect(page.getByText('Trợ lý cần hỏi thêm')).toBeVisible();
		expect(await listFarmEvents(request, token)).toHaveLength(0);

		const proposalPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		expect((await (await proposalPromise).json()).kind).toBe('PROPOSAL');
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible({ timeout: 15_000 });
		await expect
			.poll(async () => (await listFarmEvents(request, token)).length, { timeout: 10_000 })
			.toBe(1);
	});

	test('logout xoá outbox và hộ khác không thấy mục của hộ cũ', async ({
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

		await page.goto('/profile');
		await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
		await createProposal(page);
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
		await expect
			.poll(async () => (await readStoredOutbox(page)).length, { timeout: 10_000 })
			.toBe(1);

		await page.getByRole('button', { name: 'Hồ sơ' }).click();
		await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible({ timeout: 10_000 });
		await page.getByRole('button', { name: 'Đăng xuất' }).click();
		const logoutDialog = page.getByRole('alertdialog');
		await expect(logoutDialog).toBeVisible();
		await logoutDialog.getByRole('button', { name: 'Đăng xuất' }).click();
		await expect(page).toHaveURL(/\/login$/, { timeout: 10_000 });
		await expect
			.poll(async () => (await readStoredOutbox(page)).length, { timeout: 10_000 })
			.toBe(0);
		expect(confirmRequests).toHaveLength(0);
		expect(await listFarmEvents(request, tokenA)).toHaveLength(0);

		await context.setOffline(false);
		await page.goto('/login');
		await page.getByRole('textbox', { name: 'Số điện thoại' }).fill(emailB);
		await page.getByRole('textbox', { name: 'Mật khẩu' }).fill('MatKhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page).toHaveURL(/\/home$/);
		await page.goto('/voice');
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		expect(await listFarmEvents(request, tokenA)).toHaveLength(0);
		expect(await listFarmEvents(request, sessionB.accessToken)).toHaveLength(0);
	});
});
