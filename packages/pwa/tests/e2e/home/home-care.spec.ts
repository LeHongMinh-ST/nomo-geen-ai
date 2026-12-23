import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../fixtures';
import { API_BASE_URL } from '../helpers';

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
): Promise<{
	planId: string;
	unitId: string;
	taskId: string;
	taskTitle: string;
	todayDate: string;
}> {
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
		text: 'Hôm nay tôi vừa trồng 1 luống rau cải 10 m2',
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
	return { planId, unitId, taskId: task.id, taskTitle: task.title, todayDate: today.date };
}

test.describe('Care backend qua E2E và Home cũ', () => {
	test('Home cũ giữ giao diện Thời tiết/Quét sâu bệnh, không dựng khối nhắc chăm sóc mới; /care/today trả rỗng có cấu trúc', async ({
		page,
		authSession,
	}) => {
		const today = await apiGet<{
			timezone: string;
			today: unknown[];
			tomorrow: unknown[];
			overdue: unknown[];
		}>(page.request, authSession.accessToken, '/care/today');
		expect(today).toMatchObject({
			timezone: 'Asia/Ho_Chi_Minh',
			today: [],
			tomorrow: [],
			overdue: [],
		});

		await page.goto('/home');
		await expect(page.getByText('Thời tiết', { exact: true })).toBeVisible();
		await expect(page.getByText('Quét sâu bệnh', { exact: true })).toBeVisible();
		await expect(page.getByText('Nhắc chăm sóc', { exact: true })).toHaveCount(0);
	});

	test('CarePlan ACTIVE tạo task đúng ngày VN; complete qua API ghi DONE, EventLog và không còn trong /care/today', async ({
		page,
		authSession,
	}) => {
		const seeded = await seedCarePlanWithTodayTask(page.request, authSession.accessToken);
		const before = await apiGet<{
			today: Array<{ id: string; title: string; taskType: string; status: string }>;
		}>(page.request, authSession.accessToken, '/care/today');
		expect(before.today.some((task) => task.id === seeded.taskId)).toBe(true);

		const complete = await apiPost<{
			task: { status: string; completedEventId: string | null };
			event: { id: string; eventType: string } | null;
		}>(page.request, authSession.accessToken, `/care/tasks/${seeded.taskId}/complete`, {
			idempotencyKey: `care-e2e-complete-${randomUUID()}`,
		});
		expect(complete.status).toBe(200);
		expect(complete.body.task.status).toBe('DONE');
		expect(complete.body.event?.eventType).toBe('WATERING');

		const after = await apiGet<{ today: Array<{ id: string }> }>(
			page.request,
			authSession.accessToken,
			'/care/today',
		);
		expect(after.today.some((task) => task.id === seeded.taskId)).toBe(false);

		const plan = await apiGet<{
			tasks: Array<{
				id: string;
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

	test('task đến hạn tạo notification CARE_REMINDER hiển thị trong Thông báo', async ({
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

	test('dời lịch bằng trợ lý từ /farm: chọn việc, sửa ngày trên thẻ, lưu mà không sinh nhật ký', async ({
		page,
		authSession,
	}) => {
		const token = authSession.accessToken;
		const seeded = await seedCarePlanWithTodayTask(page.request, token);
		const eventsBefore = await apiGet<unknown[]>(page.request, token, '/farm-records/events');

		await page.goto('/farm?view=plan');
		await page.getByRole('button', { name: 'Sửa lịch nhắc chăm sóc' }).click();
		await expect(page.getByText('Bạn muốn dời lịch việc nào?').first()).toBeVisible();
		await page
			.getByRole('button', { name: new RegExp(`${seeded.taskTitle} ·`) })
			.first()
			.click();
		await expect(page.getByText('Bạn muốn dời việc này sang ngày nào?').first()).toBeVisible();
		await page.getByRole('button', { name: 'Ngày mai', exact: true }).click();
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		await expect(page.getByText(/^Ngày mới: /).first()).toBeVisible();

		await page.getByRole('button', { name: 'Sửa', exact: true }).click();
		const targetDate = new Date(`${seeded.todayDate}T00:00:00.000Z`);
		targetDate.setUTCDate(targetDate.getUTCDate() + 5);
		const target = targetDate.toISOString().slice(0, 10);
		const display = target.split('-').reverse().join('/');
		await page.getByRole('dialog').getByRole('textbox').fill(display);
		await page.getByRole('button', { name: 'Xong', exact: true }).click();
		await expect(page.getByText(`Ngày mới: ${display}`).first()).toBeVisible();
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible({ timeout: 15_000 });

		const plan = await apiGet<{ tasks: Array<{ id: string; dueDate: string; status: string }> }>(
			page.request,
			token,
			`/care/plans/${seeded.planId}`,
		);
		expect(plan.tasks.find((task) => task.id === seeded.taskId)).toMatchObject({
			dueDate: target,
			status: 'PENDING',
		});
		expect(await apiGet<unknown[]>(page.request, token, '/farm-records/events')).toHaveLength(
			eventsBefore.length,
		);
	});
});
