import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
	API_BASE_URL,
	ingestWeather,
	isApiResponse,
	registerAccount,
	uniqueEmail,
} from '../helpers';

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
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open('nomogreen-pwa');
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			try {
				if (!db.objectStoreNames.contains(name)) return [];
				return await new Promise<Array<Record<string, unknown>>>((resolve, reject) => {
					const transaction = db.transaction(name, 'readonly');
					const request = transaction.objectStore(name).getAll();
					request.onsuccess = () => resolve(request.result as Array<Record<string, unknown>>);
					request.onerror = () => reject(request.error);
				});
			} finally {
				db.close();
			}
		}, storeName)
		.catch(() => []);
}

async function apiPost<T>(
	request: APIRequestContext,
	token: string,
	path: string,
	data: unknown,
): Promise<{ status: number; body: T }> {
	const response = await request.post(`${API_BASE_URL}${path}`, {
		headers: { authorization: `Bearer ${token}` },
		data,
	});
	return { status: response.status(), body: (await response.json()) as T };
}

async function apiGet<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
	const response = await request.get(`${API_BASE_URL}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as T;
}

async function seedCarePlanWithTodayTask(
	request: APIRequestContext,
	token: string,
): Promise<{ planId: string; unitId: string; taskId: string; taskTitle: string }> {
	const unique = randomUUID();
	const session = await apiPost<{ sessionId: string }>(request, token, '/capture/sessions', {
		screen: 'home',
	});
	expect(session.status).toBe(201);
	const plantingTurn = await apiPost<{
		state: string;
		options?: Array<{ value: string; label: string }>;
	}>(request, token, `/capture/sessions/${session.body.sessionId}/turns`, {
		clientTurnId: `care-g13-plant-${unique}`,
		modality: 'TEXT',
		text: 'Hôm nay tôi vừa trồng 1 luống rau cải',
	});
	expect(plantingTurn.status).toBe(201);
	const cabbage = plantingTurn.body.options?.find((option) => option.label === 'Cải ngọt');
	if (!cabbage) throw new Error('Missing Cải ngọt option for planting seed');
	const plantingChip = await apiPost<{ state: string; draftVersion: number }>(
		request,
		token,
		`/capture/sessions/${session.body.sessionId}/turns`,
		{
			clientTurnId: `care-g13-plant-chip-${unique}`,
			modality: 'CHIP',
			chip: { slot: 'species', value: cabbage.value, label: cabbage.label },
		},
	);
	expect(plantingChip.status).toBe(201);
	expect(plantingChip.body.state).toBe('CONFIRMING');
	const plantingConfirm = await apiPost<{
		createdRefs: Array<{ entityType: string; id?: string; unitId?: string }>;
	}>(request, token, `/capture/sessions/${session.body.sessionId}/confirm`, {
		draftVersion: plantingChip.body.draftVersion,
		idempotencyKey: `care-g13-plant-confirm-${unique}`,
	});
	expect(plantingConfirm.status).toBe(201);

	const unitRef = plantingConfirm.body.createdRefs.find(
		(ref) => ref.entityType === 'PRODUCTION_UNIT',
	);
	let unitId = unitRef?.id ?? unitRef?.unitId;
	if (!unitId) {
		const units = await apiGet<Array<{ id: string; speciesLabel: string }>>(
			request,
			token,
			'/farm-records/units',
		);
		unitId = units.find((unit) => unit.speciesLabel === 'Cải ngọt')?.id;
	}
	if (!unitId) throw new Error('Missing seeded production unit');

	const careSession = await apiPost<{ sessionId: string }>(request, token, '/capture/sessions', {
		unitId,
		screen: 'home',
	});
	expect(careSession.status).toBe(201);
	const careTurn = await apiPost<{ state: string; draftVersion: number }>(
		request,
		token,
		`/capture/sessions/${careSession.body.sessionId}/turns`,
		{
			clientTurnId: `care-g13-plan-${unique}`,
			modality: 'TEXT',
			text: 'Lập kế hoạch chăm sóc cho cải ngọt',
		},
	);
	expect(careTurn.status).toBe(201);
	expect(careTurn.body.state).toBe('CONFIRMING');
	const careConfirm = await apiPost<{
		createdRefs: Array<{ entityType: string; planId?: string }>;
	}>(request, token, `/capture/sessions/${careSession.body.sessionId}/confirm`, {
		draftVersion: careTurn.body.draftVersion,
		idempotencyKey: `care-g13-plan-confirm-${unique}`,
	});
	expect(careConfirm.status).toBe(201);
	const planId = careConfirm.body.createdRefs.find((ref) => ref.entityType === 'CARE_PLAN')?.planId;
	if (!planId) throw new Error('Missing created care plan');

	const today = await apiGet<{
		date: string;
		today: Array<{ id: string; title: string; taskType: string; status: string }>;
	}>(request, token, '/care/today');
	const task = today.today.find((item) => item.taskType === 'watering') ?? today.today[0];
	if (!task) throw new Error('Care plan did not produce a task due today');
	return { planId, unitId, taskId: task.id, taskTitle: task.title };
}

test.describe('Offline G-13: cache đọc Home/hồ sơ và queue việc chăm sóc', () => {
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
	test('tắt mạng xem cache Home/hồ sơ, queue complete rồi online đồng bộ đúng 1 lần', async ({
		page,
		context,
		authSession,
	}) => {
		const token = authSession.accessToken;
		const seeded = await seedCarePlanWithTodayTask(page.request, token);
		const displayName = authSession.household.displayName;

		const farmProfilePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.goto('/farm');
		expect((await farmProfilePromise).status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Vườn' })).toBeVisible();

		await page.goto('/home');
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		await expect(page.getByText(seeded.taskTitle).first()).toBeVisible();
		await prepareOfflineReload(page);
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();

		const completeRequests: string[] = [];
		page.on('request', (request) => {
			if (
				request.method() === 'POST' &&
				/\/api\/v1\/care\/tasks\/[^/]+\/complete$/.test(new URL(request.url()).pathname)
			) {
				completeRequests.push(request.url());
			}
		});

		await context.setOffline(true);
		await page.reload();
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi (sáng|chiều|tối)/ }),
		).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText(displayName).first()).toBeVisible();
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		await expect(page.getByText(seeded.taskTitle).first()).toBeVisible();
		await expect(page.getByText('Dữ liệu đã lưu').first()).toBeVisible();
		await expect(page.getByText(/không phải dữ liệu mới/).first()).toBeVisible();
		await expect(page.getByText('Đang offline').first()).toBeVisible();

		const careSection = page.getByRole('region', { name: 'Nhắc chăm sóc' });
		const taskArticle = careSection.locator('article', { hasText: seeded.taskTitle });
		await taskArticle.getByRole('button', { name: 'Xem chi tiết' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('heading', { name: seeded.taskTitle })).toBeVisible();
		await dialog.getByRole('button', { name: 'Hoàn thành việc' }).click();
		await expect(page.getByText(`Đã xếp hàng hoàn thành: ${seeded.taskTitle}`)).toBeVisible();
		await expect(dialog).toBeHidden();
		await expect(careSection.getByText(`Hoàn thành: ${seeded.taskTitle}`)).toBeVisible();
		await expect(page.getByText(/1 thao tác đang chờ mạng/).first()).toBeVisible();
		expect(completeRequests).toHaveLength(0);

		const storedOutbox = await readStoredStore(page, 'outbox');
		expect(storedOutbox).toHaveLength(1);
		expect(storedOutbox[0]).toMatchObject({ modality: 'care', payloadKind: 'care_task' });

		// Hồ sơ sản xuất vẫn đọc được từ cache khi offline.
		await page.goto('/farm');
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByRole('heading', { name: 'Vườn' })).toBeVisible();
		await expect(page.getByText('Dữ liệu đã lưu').first()).toBeVisible();

		await page.goto('/home');
		await expect(page.getByText(seeded.taskTitle).first()).toBeVisible({ timeout: 15_000 });
		await expect(careSection.getByText(`Hoàn thành: ${seeded.taskTitle}`)).toBeVisible();

		const careResponsesAfterReconnect: string[] = [];
		page.on('response', (response) => {
			if (isApiResponse(response, '/care/today', 'GET') && response.status() === 200) {
				careResponsesAfterReconnect.push(response.url());
			}
		});

		await context.setOffline(false);
		await expect.poll(() => completeRequests.length, { timeout: 15_000 }).toBe(1);
		await expect
			.poll(
				async () => {
					const plan = await apiGet<{
						tasks: Array<{ id: string; status: string }>;
					}>(page.request, token, `/care/plans/${seeded.planId}`);
					return plan.tasks.find((task) => task.id === seeded.taskId)?.status;
				},
				{ timeout: 15_000 },
			)
			.toBe('DONE');

		await expect(careSection.getByText(seeded.taskTitle)).toHaveCount(0, { timeout: 15_000 });
		await expect.poll(() => careResponsesAfterReconnect.length, { timeout: 10_000 }).toBe(1);
		await expect.poll(() => readStoredStore(page, 'outbox').then((rows) => rows.length)).toBe(0);

		await page.reload();
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		expect(completeRequests).toHaveLength(1);
	});

	test('banner offline nằm trong flow: bấm được Quay lại ở /farm và Thông báo ở Home', async ({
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
		await expect(page).toHaveURL(/\/profile$/);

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
		context,
		authSession,
	}) => {
		const householdA = authSession.household.householdId;
		const displayNameA = authSession.household.displayName;

		await page.goto('/home');
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		await page.goto('/farm');
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Vườn' })).toBeVisible();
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

		const displayNameB = `Hộ B ${randomUUID().slice(0, 8)}`;
		const sessionB = await registerAccount(page.request, {
			loginIdentifier: uniqueEmail('offline-g13-b'),
			displayName: displayNameB,
		});
		expect(sessionB.household.householdId).not.toBe(householdA);
		await page.goto('/home');
		await expect(page.getByText(displayNameB).first()).toBeVisible({ timeout: 15_000 });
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

		await prepareOfflineReload(page);
		await context.setOffline(true);
		await page.reload();
		await expect(page.getByText(displayNameB).first()).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText(displayNameA)).toHaveCount(0);
		await expect(page.getByText('Dữ liệu đã lưu').first()).toBeVisible();
		await expect(page.getByText(/không phải dữ liệu mới/).first()).toBeVisible();
	});
});
