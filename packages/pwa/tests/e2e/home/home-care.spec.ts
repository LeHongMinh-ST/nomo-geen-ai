import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../fixtures';
import { API_BASE_URL, isApiResponse } from '../helpers';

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
		clientTurnId: `care-e2e-plant-${unique}`,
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
			clientTurnId: `care-e2e-plant-chip-${unique}`,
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
		idempotencyKey: `care-e2e-plant-confirm-${unique}`,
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
			clientTurnId: `care-e2e-plan-${unique}`,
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
		idempotencyKey: `care-e2e-plan-confirm-${unique}`,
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

test.describe('Home nhắc chăm sóc thật qua API /care/today', () => {
	test('chưa có kế hoạch chăm sóc thì Home hiển thị rỗng có cấu trúc', async ({ page }) => {
		const careTodayPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/care/today', 'GET'),
		);
		await page.goto('/home');
		const careTodayResponse = await careTodayPromise;
		expect(careTodayResponse.status()).toBe(200);
		const body = await careTodayResponse.json();
		expect(body).toMatchObject({
			timezone: 'Asia/Ho_Chi_Minh',
			today: [],
			tomorrow: [],
			overdue: [],
		});

		const careSection = page.getByRole('region', { name: 'Nhắc chăm sóc' });
		await expect(careSection.getByRole('heading', { name: 'Nhắc chăm sóc' })).toBeVisible();
		await expect(careSection.getByText('Chưa có việc chăm sóc')).toBeVisible();
		await expect(
			careSection.getByText('Việc chăm sóc theo kế hoạch sẽ hiện tại đây khi đến ngày.'),
		).toBeVisible();
	});

	test('CarePlan ACTIVE hiện task đúng ngày VN, complete qua API ghi EventLog/DONE và cập nhật UI', async ({
		page,
		authSession,
	}) => {
		const seeded = await seedCarePlanWithTodayTask(page.request, authSession.accessToken);

		const careTodayPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/care/today', 'GET'),
		);
		await page.goto('/home');
		const careTodayResponse = await careTodayPromise;
		expect(careTodayResponse.status()).toBe(200);
		const initialToday = await careTodayResponse.json();
		expect(
			initialToday.today.some((task: { id: string; title: string }) => task.id === seeded.taskId),
		).toBe(true);

		const careSection = page.getByRole('region', { name: 'Nhắc chăm sóc' });
		await expect(careSection.getByRole('heading', { name: 'Hôm nay' })).toBeVisible();
		const taskArticle = careSection.locator('article', { hasText: seeded.taskTitle });
		await expect(taskArticle).toBeVisible();
		await taskArticle.getByRole('button', { name: 'Xem chi tiết' }).click();

		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('heading', { name: seeded.taskTitle })).toBeVisible();
		await expect(dialog.getByText('Cải ngọt · Luống Cải ngọt')).toBeVisible();

		const completePromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/care\/tasks\/[^/]+\/complete$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'POST',
		);
		const refreshPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/care/today', 'GET'),
		);
		await dialog.getByRole('button', { name: 'Hoàn thành việc' }).click();
		const completeResponse = await completePromise;
		expect(completeResponse.status()).toBe(200);
		const completeBody = await completeResponse.json();
		expect(completeBody.task.status).toBe('DONE');
		expect(completeBody.event?.eventType).toBe('WATERING');

		const refreshed = await refreshPromise;
		expect(refreshed.status()).toBe(200);
		expect((await refreshed.json()).today.map((task: { id: string }) => task.id)).not.toContain(
			seeded.taskId,
		);

		await expect(dialog).toBeHidden();
		await expect(careSection.getByText(seeded.taskTitle)).toHaveCount(0);
		await expect(page.getByText(`Đã hoàn thành: ${seeded.taskTitle}`)).toBeVisible();

		const plan = await apiGet<{
			tasks: Array<{
				id: string;
				title: string;
				status: string;
				completedEventId: string | null;
			}>;
		}>(page.request, authSession.accessToken, `/care/plans/${seeded.planId}`);
		const doneTask = plan.tasks.find((task) => task.id === seeded.taskId);
		expect(doneTask).toMatchObject({ status: 'DONE' });
		expect(doneTask?.completedEventId).toBeTruthy();

		const events = await apiGet<
			Array<{ id: string; eventType: string; payload?: Record<string, unknown> }>
		>(page.request, authSession.accessToken, `/farm-records/events?unitId=${seeded.unitId}`);
		const event = events.find((item) => item.id === doneTask?.completedEventId);
		expect(event).toBeTruthy();
		expect(event?.eventType).toBe('WATERING');
		expect(event?.payload).toMatchObject({ careTaskId: seeded.taskId });
	});

	test('task đến hạn tạo notification CARE_REMINDER hiển thị trên Home/Thông báo', async ({
		page,
		authSession,
	}) => {
		await seedCarePlanWithTodayTask(page.request, authSession.accessToken);

		let reminderTitle = '';
		await expect
			.poll(
				async () => {
					const response = await page.request.get(`${API_BASE_URL}/notifications`, {
						headers: { authorization: `Bearer ${authSession.accessToken}` },
					});
					if (!response.ok()) return false;
					const body = (await response.json()) as {
						items: Array<{ notificationId: string; category: string; title: string }>;
					};
					const reminder = body.items.find((item) => item.category === 'CARE_REMINDER');
					reminderTitle = reminder?.title ?? '';
					return Boolean(reminder);
				},
				{ timeout: 20_000 },
			)
			.toBe(true);
		if (!reminderTitle) throw new Error('Missing CARE_REMINDER notification title');

		await page.goto('/home');
		const notificationsButton = page.getByRole('button', { name: /Thông báo, \d+ tin mới/ });
		await expect(notificationsButton).toBeVisible();
		await notificationsButton.click();
		await expect(page).toHaveURL(/\/notifications$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Thông báo' })).toBeVisible();
		await expect(page.getByText(reminderTitle).first()).toBeVisible();
	});
});
