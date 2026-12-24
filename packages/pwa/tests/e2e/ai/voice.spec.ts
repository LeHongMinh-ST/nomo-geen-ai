import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
	API_BASE_URL,
	isApiResponse,
	openVoiceAssistant,
	assistantBody as readAssistantBody,
	sendAssistantMessage,
} from '../helpers';

async function apiList<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
	const response = await request.get(`${API_BASE_URL}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as T;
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

async function waitForCaptureSaved(
	request: APIRequestContext,
	token: string,
	sessionId?: string,
): Promise<boolean> {
	const data = await apiList<{
		items: Array<{ category: string; payloadRefs?: { sessionId?: string } }>;
	}>(request, token, '/notifications');
	return data.items.some(
		(item) =>
			item.category === 'CAPTURE_SAVED' &&
			(sessionId ? item.payloadRefs?.sessionId === sessionId : true),
	);
}

test.describe('Home dashboard', () => {
	test('hiển thị thời tiết thật và điều hướng Hỏi AI sang /voice', async ({ page }) => {
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();
		expect((await weatherResponse).ok()).toBe(true);
		await expect(page.getByText('Thời tiết', { exact: true })).toBeVisible();
		await expect(page.getByText(/Độ ẩm/).first()).toBeVisible();
		await expect(page.getByText('Quét sâu bệnh', { exact: true })).toBeVisible();
		await expect(page.getByText('Nhắc chăm sóc', { exact: true })).toHaveCount(0);
		await expect(page.getByText('Hỏi NomoGreen AI', { exact: true })).toHaveCount(0);
		await expect(page.getByText('Nắng nhẹ · Độ ẩm 75%')).toHaveCount(0);

		await page.getByRole('button', { name: 'Hỏi AI', exact: true }).first().click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await expect(page.getByRole('button', { name: 'Bắt đầu nói' }).first()).toBeVisible();
	});

	test('nút Xem 7 ngày mở trang thời tiết 7 ngày', async ({ page }) => {
		const initialWeatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		const weatherPagePayload = await (await initialWeatherResponse).json();
		await page.getByRole('button', { name: 'Xem 7 ngày' }).click();
		await expect(page).toHaveURL(/\/weather$/);
		await expect(page).toHaveTitle('NomoGreen AI - Thời tiết 7 ngày');
		await expect(page.getByRole('heading', { name: 'Thời tiết 7 ngày' })).toBeVisible();
		expect(weatherPagePayload.available).toBe(true);
		const temperature = weatherPagePayload.snapshot?.current?.temperature_2m;
		if (typeof temperature === 'number') {
			const label = `${Number.isInteger(temperature) ? temperature : temperature.toFixed(1)}°C`;
			await expect(page.getByText(label, { exact: true })).toBeVisible();
		}
		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});

	test('trang thời tiết vẽ đủ 7 ngày từ response weather/current', async ({ page }) => {
		const dates = [
			'2026-12-20',
			'2026-12-21',
			'2026-12-22',
			'2026-12-23',
			'2026-12-24',
			'2026-12-25',
			'2026-12-26',
		];
		await page.route('**/api/v1/weather/current*', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					available: true,
					location: { provinceCode: '01', communeCode: '00004' },
					snapshot: {
						snapshotId: 'weather-7d',
						location: { provinceCode: '01', communeCode: '00004' },
						observedAt: '2026-12-20T00:00:00.000Z',
						validFrom: '2026-12-20T00:00:00.000Z',
						validUntil: '2026-12-20T06:00:00.000Z',
						current: {
							temperature_2m: 24.5,
							relative_humidity_2m: 78,
							precipitation: 0.2,
							wind_speed_10m: 6.1,
						},
						hourly: dates.map((date, index) => ({
							time: `${date}T12:00`,
							temperature_2m: 20 + index,
							precipitation_probability: (index + 1) * 10,
						})),
						daily: dates.map((time, index) => ({
							time,
							temperature_2m_max: index === 0 ? 27 : 25,
							temperature_2m_min: index === 0 ? 20 : 15,
							precipitation_sum: index === 0 ? 4 : 0,
						})),
						source: 'open-meteo',
						fetchedAt: '2026-12-20T00:00:00.000Z',
					},
					alerts: [],
					impacts: [],
				}),
			}),
		);
		await page.goto('/home');
		await page.getByRole('button', { name: 'Xem 7 ngày' }).click();
		await expect(page).toHaveURL(/\/weather$/);
		await expect(page.getByRole('heading', { name: 'Thời tiết 7 ngày' })).toBeVisible();
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		await expect(page.getByText(/cao 27° · thấp 20°$/)).toBeVisible();
		await expect(page.getByTestId('forecast-day')).toHaveCount(7);
		const first = page.getByTestId('forecast-day').first();
		await expect(first).toContainText('Hôm nay');
		await expect(first).toContainText('20/12');
		await expect(first).toContainText('10%');
		await expect(first).toContainText('27°');
		await expect(first).toContainText('Mưa 4 mm');
		const second = page.getByTestId('forecast-day').nth(1);
		await expect(second).toContainText('Thứ Hai');
		await expect(second).toContainText('21/12');
		await expect(second).toContainText('20%');
		await expect(second).toContainText('Trời rét');
		await expect(page.getByTestId('forecast-day').last()).toContainText('Thứ Bảy');
		await expect(page.getByTestId('forecast-day').last()).toContainText('26/12');
	});
});

test.describe('Nhập liệu bằng giọng nói/nhập chữ trên /voice', () => {
	test('luồng 0-text: mic → ASR → đề xuất → xác nhận → FarmRecords + CAPTURE_SAVED', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		await expect(page.getByRole('button', { name: 'Bắt đầu nói' }).first()).toBeVisible();
		await page.getByRole('button', { name: 'Bắt đầu nói' }).first().click();
		await expect(page.getByText('Đang nghe bạn nói…')).toBeVisible();
		await page.waitForTimeout(400);

		const uploadPromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === '/api/v1/speech/asr/upload' &&
				response.request().method() === 'POST',
		);
		const assistantPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Dừng và gửi' }).first().click();
		const uploadResponse = await uploadPromise;
		expect(uploadResponse.status()).toBe(201);
		expect((await uploadResponse.json()).transcript).toBe('Hôm nay trồng 1 luống cải ngọt');
		const assistantResponse = await assistantPromise;
		expect(assistantResponse.status()).toBe(200);
		const assistantBody = (await readAssistantBody(assistantResponse)) as {
			kind: string;
			captureSessionId?: string;
		};
		expect(assistantBody.kind).toBe('CLARIFY');
		expect(assistantBody.captureSessionId).toBeTruthy();
		await expect(page.getByText(/rộng khoảng bao nhiêu mét vuông/).first()).toBeVisible();
		await page.getByRole('button', { name: '~10 m²' }).click();

		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Loài: Cải ngọt').first()).toBeVisible();
		await expect(page.getByText('Giọng nói').first()).toBeVisible();

		const before = await apiList<unknown[]>(
			page.request,
			authSession.accessToken,
			'/farm-records/events',
		);
		expect(before).toHaveLength(0);

		const confirmPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		const confirmResponse = await confirmPromise;
		expect(confirmResponse.status()).toBe(201);
		const confirmBody = await confirmResponse.json();
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();
		expect(confirmBody.createdRefs.map((ref: { entityType: string }) => ref.entityType)).toEqual(
			expect.arrayContaining(['SITE', 'PRODUCTION_UNIT', 'EVENT_LOG']),
		);

		const events = await apiList<Array<Record<string, unknown>>>(
			page.request,
			authSession.accessToken,
			'/farm-records/events',
		);
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({ eventType: 'PLANTING', source: 'VOICE_CAPTURE' });

		await expect
			.poll(
				() => waitForCaptureSaved(page.request, authSession.accessToken, confirmBody.sessionId),
				{ timeout: 10_000 },
			)
			.toBe(true);
	});

	test('bấm mic trong hội thoại hiện rõ đang nghe rồi dừng để gửi', async ({ page }) => {
		await openVoiceAssistant(page);
		await sendAssistantMessage(page, 'Hôm nay tôi trồng 1 luống cải ngọt');
		await page.getByRole('button', { name: 'Nói bằng giọng nói' }).click();
		const status = page.getByRole('status').filter({ hasText: 'Đang nghe bạn nói…' });
		await expect(status).toBeInViewport({ ratio: 1 });
		await page.getByRole('button', { name: 'Dừng và gửi' }).click();
		await expect(status).toBeHidden();
	});

	test('chữ + chip tạo đề xuất có nguồn, sửa trường rồi lưu', async ({ page, authSession }) => {
		await openVoiceAssistant(page);
		const first = await sendAssistantMessage(page, 'Hôm nay tôi vừa trồng 1 luống rau cải 10 m2');
		expect(first.response.status()).toBe(200);
		expect(first.body.kind).toBe('CLARIFY');
		const options = (first.body.clarification?.options ?? []).map((option) => option.label);
		expect(options.length).toBeGreaterThanOrEqual(4);
		expect(options).toEqual(expect.arrayContaining(['Cải ngọt', 'Cải xanh']));
		await expect(page.getByText('Trợ lý cần hỏi thêm')).toBeVisible();
		for (const label of options) {
			await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
		}

		const proposalPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		const proposalResponse = await proposalPromise;
		expect(proposalResponse.status()).toBe(200);
		const proposalBody = await readAssistantBody<{ kind: string }>(proposalResponse); // proposal
		expect(proposalBody.kind).toBe('PROPOSAL');

		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Loài: Cải ngọt').first()).toBeVisible();
		await expect(page.getByText('Gõ tay').first()).toBeVisible();

		await page.getByRole('button', { name: 'Sửa', exact: true }).click();
		await expect(page.getByText('Chọn thông tin cần sửa')).toBeVisible();
		await page.getByRole('button', { name: /Tên nơi trồng/ }).click();
		await page.getByRole('textbox', { name: 'Hoặc nhập khác' }).fill('Luống cải kiểm thử');
		await page.getByRole('button', { name: 'Xong' }).click();
		await expect(page.getByText('Tên: Luống cải kiểm thử')).toBeVisible();

		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);

		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();

		const events = await apiList<Array<Record<string, unknown>>>(
			page.request,
			authSession.accessToken,
			'/farm-records/events',
		);
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({ eventType: 'PLANTING', source: 'VOICE_CAPTURE' });
		const sites = await apiList<Array<{ name: string }>>(
			page.request,
			authSession.accessToken,
			'/farm-records/sites',
		);
		expect(sites.map((site) => site.name)).toContain('Luống cải kiểm thử');
	});

	test('Hủy đề xuất không lưu dữ liệu', async ({ page, authSession }) => {
		await openVoiceAssistant(page);
		const first = await sendAssistantMessage(page, 'Hôm nay tôi vừa trồng 1 luống rau cải 10 m2');
		expect(first.body.kind).toBe('CLARIFY');
		const proposalPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		await proposalPromise;
		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();

		const cancelPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/cancel$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Hủy', exact: true }).click();
		const cancelResponse = await cancelPromise;
		expect(cancelResponse.status()).toBe(200);
		expect((await cancelResponse.json()).state).toBe('DISCARDED');
		await expect(page.getByText('Đã hủy', { exact: true })).toBeVisible();
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);
	});

	test('retry cùng idempotencyKey không nhân bản bản ghi', async ({ page, authSession }) => {
		const token = authSession.accessToken;
		const created = await apiPost<{ sessionId: string }>(page.request, token, '/capture/sessions', {
			screen: 'voice',
		});
		expect(created.status).toBe(201);
		const sessionId = created.body.sessionId;
		const turn = await apiPost<{
			state: string;
			draftVersion: number;
		}>(page.request, token, `/capture/sessions/${sessionId}/turns`, {
			clientTurnId: 'idem-turn-1',
			modality: 'TEXT',
			text: 'Hôm nay trồng cải ngọt 10 m2',
		});
		expect(turn.status).toBe(201);
		expect(turn.body.state).toBe('CONFIRMING');

		const idempotencyKey = `e2e-idempotency-${randomUUID()}`;
		const first = await apiPost<{ commitId: string }>(
			page.request,
			token,
			`/capture/sessions/${sessionId}/confirm`,
			{ draftVersion: turn.body.draftVersion, idempotencyKey },
		);
		expect(first.status).toBe(201);
		const second = await apiPost<{ commitId: string }>(
			page.request,
			token,
			`/capture/sessions/${sessionId}/confirm`,
			{ draftVersion: turn.body.draftVersion, idempotencyKey },
		);
		expect(second.status).toBe(201);
		expect(second.body.commitId).toBe(first.body.commitId);

		const events = await apiList<unknown[]>(page.request, token, '/farm-records/events');
		expect(events).toHaveLength(1);
		const sites = await apiList<unknown[]>(page.request, token, '/farm-records/sites');
		expect(sites).toHaveLength(1);
		const units = await apiList<unknown[]>(page.request, token, '/farm-records/units');
		expect(units).toHaveLength(1);
	});

	test('yêu cầu dùng thuốc bị chặn theo policy, không tạo đề xuất', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		const blocked = await sendAssistantMessage(page, 'Phun thuốc cho cải ngọt liều bao nhiêu?');
		expect(blocked.body.kind).toBe('BLOCKED');
		expect(blocked.body.blockedReason).toBe('PRESCRIPTION_NOT_ALLOWED');
		await expect(page.getByText('Không thể thực hiện')).toBeVisible();
		await expect(page.getByText(/không kê liều/i)).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toHaveCount(0);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);
	});
});

test.describe('Hiểu lại và câu nhiều ý trên /voice', () => {
	test('hiện từ đã sửa, nút Sửa câu này đưa câu gốc vào ô nhập và không tự gửi', async ({
		page,
	}) => {
		let calls = 0;
		await page.route('**/api/v1/assistant/messages', async (route) => {
			calls += 1;
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					kind: 'ANSWER',
					conversationId: 'conv-understanding',
					messageId: 'msg-1',
					answer: {
						text: 'Mình đã ghi nhận việc tưới cải ngọt.',
						answerKind: 'GROUNDED',
						citations: [],
					},
					understanding: {
						heard: 'Tưới cải ngon rồi nhé',
						understood: 'Tưới cải ngọt rồi nhé',
						corrections: [{ from: 'cải ngon', to: 'cải ngọt' }],
						unit: { label: 'Cải ngọt - Luống 1', source: 'CONTEXT' },
					},
				}),
			});
		});
		await openVoiceAssistant(page);
		await sendAssistantMessage(page, 'Tưới cải ngon rồi nhé');
		await expect(page.getByText(/Mình hiểu: cải ngon → cải ngọt/)).toBeVisible();
		await expect(page.getByText(/theo câu trước: Cải ngọt - Luống 1/)).toBeVisible();
		await page.getByRole('button', { name: 'Sửa câu này' }).click();
		const input = page.getByRole('textbox', { name: 'Hỏi thêm' });
		await expect(input).toHaveValue('Tưới cải ngon rồi nhé');
		await page.waitForTimeout(300);
		expect(calls).toBe(1);
	});

	test('hiện cả câu trả lời và câu hỏi trong cùng một lượt', async ({ page }) => {
		await page.route('**/api/v1/assistant/messages', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					kind: 'CLARIFY',
					conversationId: 'conv-mixed',
					messageId: 'msg-2',
					readAnswer: {
						text: 'Ngày mai bạn có một việc.',
						answerKind: 'GROUNDED',
						citations: [],
					},
					answer: {
						text: 'Mình đã tạo bản nháp.',
						answerKind: 'ESCALATE',
						citations: [],
					},
					clarification: { question: 'Bạn xác nhận lưu chứ?', options: [] },
				}),
			});
		});
		await openVoiceAssistant(page);
		await sendAssistantMessage(page, 'Ngày mai làm gì và tưới cải ngọt rồi');
		await expect(page.getByText('Ngày mai bạn có một việc.')).toBeVisible();
		await expect(page.getByText('Mình đã tạo bản nháp.')).toBeVisible();
		await expect(page.getByText('Bạn xác nhận lưu chứ?')).toBeVisible();
	});

	test('nút Để sau gửi lựa chọn kế tiếp', async ({ page }) => {
		let posts = 0;
		await page.route('**/api/v1/assistant/messages', async (route) => {
			posts += 1;
			if (posts === 1) {
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({
						kind: 'CLARIFY',
						conversationId: 'conv-checklist',
						messageId: 'msg-3',
						captureSessionId: 'cap-e2e',
						draftVersion: 1,
						clarification: {
							question: 'Đất hiện tại ở vườn thế nào?',
							options: [],
						},
					}),
				});
				return;
			}
			expect(route.request().postDataJSON()).toMatchObject({
				text: 'Để sau',
				choice: { value: 'defer', label: 'Để sau' },
			});
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					kind: 'CLARIFY',
					conversationId: 'conv-checklist',
					messageId: 'msg-4',
					captureSessionId: 'cap-e2e',
					draftVersion: 2,
					clarification: {
						question: 'Bạn xác nhận lưu chứ?',
						options: [],
					},
				}),
			});
		});
		await page.route('**/api/v1/capture/sessions/cap-e2e', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					sessionId: 'cap-e2e',
					state: 'CLARIFYING',
					draftVersion: 1,
					schemaVersion: 1,
					context: {},
					expiresAt: '2026-12-24T00:00:00.000Z',
					discardReason: null,
					assistantQuestion: 'Đất hiện tại ở vườn thế nào?',
					options: [],
					drafts: [],
					turns: [],
				}),
			});
		});
		await openVoiceAssistant(page);
		await sendAssistantMessage(page, 'Khai báo hồ sơ vườn');
		await expect(page.getByText('Đất hiện tại ở vườn thế nào?')).toBeVisible();
		await page.getByRole('button', { name: 'Để sau' }).click();
		await expect(page.getByText('Bạn xác nhận lưu chứ?')).toBeVisible();
	});

	test('thẻ xác nhận hiện checklist bảy mục với trạng thái', async ({ page }) => {
		await page.route('**/api/v1/assistant/messages', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					kind: 'PROPOSAL',
					conversationId: 'conv-card',
					messageId: 'msg-card',
					captureSessionId: 'cap-card',
					draftVersion: 1,
					answer: {
						text: 'Mình đã tạo bản nháp hồ sơ vườn.',
						answerKind: 'ESCALATE',
						citations: [],
					},
				}),
			});
		});
		await page.route('**/api/v1/capture/sessions/cap-card', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					sessionId: 'cap-card',
					state: 'CONFIRMING',
					draftVersion: 1,
					schemaVersion: 1,
					context: {},
					expiresAt: '2026-12-24T00:00:00.000Z',
					discardReason: null,
					assistantQuestion: 'Bạn xác nhận hồ sơ vườn?',
					options: [],
					turns: [],
					drafts: [
						{
							draftId: 'draft-card',
							operation: 'CREATE',
							entityType: 'FARM_PROFILE',
							payload: { intent: 'declare_farm_profile', displayName: 'Vườn A' },
							fieldProvenance: [],
							missingRequired: [],
							missingRecommended: [],
							warnings: [],
							status: 'AWAITING_CONFIRM',
						},
					],
					gardenChecklist: [
						{ field: 'location', label: 'Vị trí', state: 'COMPLETED', required: true },
						{ field: 'areaM2', label: 'Diện tích', state: 'COMPLETED', required: false },
						{ field: 'crops', label: 'Cây trồng', state: 'MISSING', required: false },
						{ field: 'soilType', label: 'Đất hiện tại', state: 'MISSING', required: false },
						{
							field: 'baselineInputNote',
							label: 'Phân hoặc thuốc đã dùng',
							state: 'DEFERRED',
							required: false,
						},
						{ field: 'purpose', label: 'Mục đích', state: 'MISSING', required: false },
						{
							field: 'plannedStart',
							label: 'Ngày dự kiến trồng',
							state: 'DEFERRED',
							required: false,
						},
					],
				}),
			});
		});
		await openVoiceAssistant(page);
		await sendAssistantMessage(page, 'Khai báo hồ sơ vườn');
		const section = page.locator('section[aria-label="Hồ sơ vườn"]');
		await expect(section).toBeVisible();
		for (const label of [
			'Vị trí',
			'Diện tích',
			'Cây trồng',
			'Đất hiện tại',
			'Mục đích',
			'Phân hoặc thuốc đã dùng',
			'Ngày dự kiến trồng',
		]) {
			await expect(section).toContainText(label);
		}
		await expect(section).toContainText('Đã có');
		await expect(section).toContainText('Còn thiếu');
		await expect(section).toContainText('Để sau');
	});
});
