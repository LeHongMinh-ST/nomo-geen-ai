import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
	API_BASE_URL,
	assistantBody,
	type E2eAssistantBody,
	expectVoiceAssistant,
	isApiResponse,
	openVoiceAssistant,
	sendAssistantMessage,
} from '../helpers';

async function apiList<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
	const response = await request.get(`${API_BASE_URL}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as T;
}

async function openHistoryConversation(page: Page) {
	await page.goto('/voice?stage=answer');
	await page.getByRole('button', { name: 'Lịch sử hội thoại' }).click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('heading', { name: 'Lịch sử hội thoại' })).toBeVisible();
	const item = sheet.getByRole('button', { name: /Hội thoại/ }).first();
	await expect(item).toBeVisible();
	await item.click();
}

test.describe('Trợ lý AI /voice thật qua Assistant API', () => {
	test('khai báo trồng cải qua chat: chưa lưu trước xác nhận, sửa được, xác nhận rồi reload vẫn còn', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		await expectVoiceAssistant(page);

		const { response, body } = await sendAssistantMessage(
			page,
			'Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2',
		);
		expect(response.status()).toBe(200);
		expect(body.kind).toBe('PROPOSAL');
		expect(body.conversationId).toBeTruthy();
		expect(body.captureSessionId).toBeTruthy();

		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Loài: Cải ngọt').first()).toBeVisible();
		await expect(page.getByText('Gõ tay').first()).toBeVisible();
		await expect(page.getByText('Đã lưu', { exact: true })).toHaveCount(0);

		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/sites'),
		).toHaveLength(0);

		await page.getByRole('button', { name: 'Sửa', exact: true }).click();
		await expect(page.getByText('Chọn thông tin cần sửa')).toBeVisible();
		await page.getByRole('button', { name: /Tên nơi trồng/ }).click();
		const editInput = page.getByLabel('Hoặc nhập khác');
		await expect(editInput).toBeVisible();
		await editInput.fill('Luống cải ngọt số 1');
		const correctPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/correct-field$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Xong', exact: true }).click();
		const correctResponse = await correctPromise;
		expect(correctResponse.status()).toBe(201);
		await expect(page.getByText('Tên: Luống cải ngọt số 1')).toBeVisible();
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();

		await page.getByRole('button', { name: 'Sửa', exact: true }).click();
		await page.getByRole('button', { name: /Diện tích \(m²\)/ }).click();
		const areaInput = page.getByLabel('Hoặc nhập khác');
		await expect(areaInput).toBeVisible();
		await areaInput.fill('12');
		const areaCorrectPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/correct-field$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Xong', exact: true }).click();
		const areaCorrectResponse = await areaCorrectPromise;
		expect(areaCorrectResponse.status()).toBe(201);
		await expect(page.getByText('Diện tích: 12 m²')).toBeVisible();
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);

		const confirmPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		const confirmResponse = await confirmPromise;
		expect(confirmResponse.status()).toBe(201);
		const commit = (await confirmResponse.json()) as {
			status: string;
			createdRefs: Array<{ entityType: string }>;
		};
		expect(commit.status).toBe('COMMITTED');
		expect(commit.createdRefs.map((ref) => ref.entityType)).toEqual(
			expect.arrayContaining(['SITE', 'PRODUCTION_UNIT', 'EVENT_LOG']),
		);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();

		const eventsAfter = await apiList<unknown[]>(
			page.request,
			authSession.accessToken,
			'/farm-records/events',
		);
		expect(eventsAfter).toHaveLength(1);
		const sitesAfter = await apiList<Array<{ name?: string }>>(
			page.request,
			authSession.accessToken,
			'/farm-records/sites',
		);
		expect(sitesAfter.some((site) => site.name === 'Luống cải ngọt số 1')).toBe(true);

		await page.reload();
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await openHistoryConversation(page);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();
		await expect(page.getByText('Tên: Luống cải ngọt số 1')).toBeVisible();
		await expect(
			page.getByText('Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2').first(),
		).toBeVisible();
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(1);
	});

	test('câu nói thiếu loài: hỏi ngược loại cải nào, trả lời tên loài rồi tạo đề xuất', async ({
		page,
	}) => {
		await openVoiceAssistant(page);
		const first = await sendAssistantMessage(page, 'Hôm nay tôi vừa trồng một luống rau cải 10 m2');
		expect(first.body.kind).toBe('CLARIFY');
		expect(first.body.clarification?.question).toContain('Cải ngọt');
		expect(first.body.clarification?.options?.map((option) => option.label)).toContain('Cải ngọt');
		await expect(page.getByText(/loại nào: .*Cải ngọt.*Cải xanh/i)).toBeVisible();

		const second = await sendAssistantMessage(page, 'Cải ngọt');
		expect(second.body.kind).toBe('PROPOSAL');
		expect(second.body.captureSessionId).toBe(first.body.captureSessionId);
		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Loài: Cải ngọt').first()).toBeVisible();
	});

	test('khai báo hồ sơ vườn qua chat: trường + nguồn, chỉ lưu sau xác nhận', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		const started = await sendAssistantMessage(
			page,
			'Khai báo hồ sơ vườn: diện tích 50 m2, đất thịt, nguồn nước giếng khoan',
		);
		expect(started.body.kind).toBe('CLARIFY');
		await expect(page.getByText('Bạn muốn đặt tên hồ sơ vườn là gì?')).toBeVisible();
		const named = await sendAssistantMessage(page, 'Vườn nhà Lan');
		expect(named.body.kind).toBe('CLARIFY');
		await expect(page.getByText('Vườn của bạn ở tỉnh và xã nào ạ?')).toBeVisible();
		const proposal = await sendAssistantMessage(page, 'Hà Nội, Ba Đình');
		expect(proposal.body.kind).toBe('PROPOSAL');
		expect(proposal.body.captureSessionId).toBe(started.body.captureSessionId);
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Sửa Hồ sơ vườn' })).toBeVisible();
		await expect(page.getByText('Diện tích: 50 m²').first()).toBeVisible();
		await expect(page.getByText('Loại đất: đất thịt').first()).toBeVisible();
		await expect(page.getByText('Gõ tay').first()).toBeVisible();
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/farms'),
		).toHaveLength(0);

		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible({ timeout: 15_000 });
		const farms = await apiList<Array<{ areaM2?: number; soilType?: string }>>(
			page.request,
			authSession.accessToken,
			'/farm-records/farms',
		);
		expect(farms).toHaveLength(1);
		expect(farms[0]?.areaM2).toBe(50);
		expect(farms[0]?.soilType).toBe('đất thịt');
	});

	test('hỏi KB: ANSWER có nguồn/chunkId/disclaimer, text hiển thị đầy đủ, reload xem lại từ lịch sử', async ({
		page,
	}) => {
		await openVoiceAssistant(page);
		const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
		const { response, body } = await sendAssistantMessage(page, question);
		expect(response.status()).toBe(200);
		expect(body.kind).toBe('ANSWER');
		expect(body.answer?.answerKind).toBe('GROUNDED');
		const citation = (body.answer?.citations ?? []).find(
			(item) => item.title === 'Phòng trừ sâu tơ trên cải ngọt',
		);
		expect(citation?.chunkId).toBeTruthy();
		if (!citation?.chunkId) throw new Error('Missing grounded citation chunkId');

		await expect(page.locator('[data-answer-kind="GROUNDED"]').first()).toBeVisible();
		await expect(page.getByText('GROUNDED · Có nguồn đã duyệt')).toHaveCount(0);
		await expect(page.getByText(citation.title).first()).toBeVisible();
		await expect(page.locator(`[data-chunk-id~="${citation.chunkId}"]`).first()).toBeVisible();
		await expect(page.getByText(/Thông tin mang tính tham khảo/)).toBeVisible();

		await expect(page.getByRole('button', { name: 'Nghe đọc' })).toHaveCount(0);

		await page.reload();
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await openHistoryConversation(page);
		await expect(page.getByText(question).first()).toBeVisible();
		await expect(page.locator('[data-answer-kind="GROUNDED"]').first()).toBeVisible();
		await expect(page.locator(`[data-chunk-id~="${citation.chunkId}"]`).first()).toBeVisible();
	});

	test('CLARIFY options bấm tiếp được, BLOCKED có lý do, micro bị từ chối vẫn gõ/chip được', async ({
		page,
	}) => {
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'mediaDevices', {
				value: {
					getUserMedia: () =>
						Promise.reject(new DOMException('Từ chối quyền mic', 'NotAllowedError')),
				},
				configurable: true,
			});
		});
		await openVoiceAssistant(page);
		await expectVoiceAssistant(page);

		await page.getByRole('button', { name: 'Bắt đầu nói' }).first().click();
		await expect(page.getByText(/Chưa được cấp quyền mic/)).toBeVisible();
		await page.getByRole('button', { name: 'Gõ câu hỏi' }).click();
		await expect(page.getByRole('textbox', { name: 'Câu hỏi cho trợ lý AI' })).toBeEnabled();

		const first = await sendAssistantMessage(page, 'Hôm nay tôi vừa trồng 1 luống rau cải 10 m2');
		expect(first.response.status()).toBe(200);
		expect(first.body.kind).toBe('CLARIFY');
		expect(first.body.captureSessionId).toBeTruthy();
		const options = (first.body.clarification?.options ?? []).map((option) => option.label);
		expect(options.length).toBeGreaterThan(0);
		await expect(page.getByText('Trợ lý cần hỏi thêm')).toBeVisible();
		for (const label of options) {
			await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
		}

		const nextPromise = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Cải ngọt', exact: true }).click();
		const nextResponse = await nextPromise;
		expect(nextResponse.status()).toBe(200);
		const nextBody = await assistantBody<E2eAssistantBody>(nextResponse);
		expect(nextBody.kind).toBe('PROPOSAL');
		expect(nextBody.conversationId).toBe(first.body.conversationId);
		expect(nextBody.captureSessionId).toBe(first.body.captureSessionId);
		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();

		await page.getByRole('button', { name: 'Hội thoại mới' }).click();
		const blocked = await sendAssistantMessage(page, 'Phun thuốc cho cải ngọt liều bao nhiêu?');
		expect(blocked.body.kind).toBe('BLOCKED');
		expect(blocked.body.blockedReason).toBe('PRESCRIPTION_NOT_ALLOWED');
		await expect(page.getByText('Không thể thực hiện')).toBeVisible();
		await expect(page.getByText(/không kê liều/i)).toBeVisible();
		await expect(page.getByText('Nguồn tham khảo')).toHaveCount(0);
		await expect(page.getByText(/GROUNDED ·/)).toHaveCount(0);
	});

	test('lỗi mạng khi gửi có thông báo + retry; xác nhận offline không tự lưu và đồng bộ đúng 1 lần', async ({
		page,
		context,
		authSession,
	}) => {
		let failOnce = true;
		await page.route('**/api/v1/assistant/messages', async (route) => {
			if (failOnce) {
				failOnce = false;
				await route.abort('failed');
				return;
			}
			await route.continue();
		});
		await openVoiceAssistant(page);
		await page.getByRole('button', { name: 'Gõ câu hỏi' }).click();
		const input = page.getByRole('textbox', { name: 'Câu hỏi cho trợ lý AI' });
		await input.fill('Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2');
		await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).first().click();
		await expect(page.getByText('Chưa gửi được')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();

		const retryPromise = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Thử lại' }).click();
		const retryResponse = await retryPromise;
		expect(retryResponse.status()).toBe(200);
		expect((await assistantBody<E2eAssistantBody>(retryResponse)).kind).toBe('PROPOSAL');
		await page.unroute('**/api/v1/assistant/messages');
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();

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
		expect(confirmRequests).toHaveLength(0);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);

		await context.setOffline(false);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible({ timeout: 15_000 });
		expect(confirmRequests).toHaveLength(1);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(1);
	});

	test('mở /voice?q=... đã encode từ Home tự gửi câu hỏi và hiển thị câu trả lời', async ({
		page,
	}) => {
		const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
		await page.goto(`/voice?q=${encodeURIComponent(question)}`);

		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await expect(page.getByText(question).first()).toBeVisible();
		await expect(page.locator('[data-answer-kind="GROUNDED"]').first()).toBeVisible({
			timeout: 20_000,
		});
		await expect(page.getByText('Nguồn tham khảo').first()).toBeVisible();
	});

	test('/voice?q rỗng hoặc chỉ khoảng trắng không gửi câu hỏi', async ({ page }) => {
		const messageRequests: string[] = [];
		page.on('request', (request) => {
			if (new URL(request.url()).pathname === '/api/v1/assistant/messages') {
				messageRequests.push(request.url());
			}
		});
		await page.goto('/voice?q=%20%20');
		await page.waitForLoadState('networkidle');

		await expectVoiceAssistant(page);
		await expect(page.getByText('Khai báo trồng 1 luống cải ngọt')).toBeVisible();
		expect(messageRequests).toHaveLength(0);
	});
});

test.describe('Hồ sơ hộ bằng hội thoại (onboarding + sửa từ Cá nhân)', () => {
	test('onboarding bằng hội thoại tạo hồ sơ hộ + vườn/đơn vị sau xác nhận', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		const started = await sendAssistantMessage(
			page,
			'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình, diện tích 20 m2, nhà tôi có trẻ nhỏ, muốn bán ra thị trường',
		);
		expect(started.response.status()).toBe(200);
		expect(started.body.kind).toBe('PROPOSAL');
		expect(started.body.captureSessionId).toBeTruthy();
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		await expect(page.getByText('Hồ sơ hộ').first()).toBeVisible();
		await expect(page.getByText(/Mục tiêu:/).first()).toBeVisible();
		await expect(page.getByText(/Nhóm cần chú ý:/).first()).toBeVisible();

		const before = await apiList<{
			household: {
				goals?: string[];
				sensitiveGroups?: string[];
				provinceCode: string;
				communeCode: string;
			};
		}>(page.request, authSession.accessToken, '/households/me');
		expect(before.household.goals ?? []).toEqual([]);
		expect(before.household.sensitiveGroups ?? []).toEqual([]);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/sites'),
		).toHaveLength(0);

		const confirmPromise = page.waitForResponse((res) =>
			/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(res.url()).pathname),
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		const confirm = await confirmPromise;
		expect(confirm.status()).toBe(201);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();

		const after = await apiList<{
			household: {
				goals?: string[];
				sensitiveGroups?: string[];
				provinceCode: string;
				communeCode: string;
			};
		}>(page.request, authSession.accessToken, '/households/me');
		expect(after.household).toMatchObject({
			provinceCode: '01',
			communeCode: '00004',
			goals: ['market_sale'],
			sensitiveGroups: ['children'],
		});
		const profile = await apiList<{ sites: Array<{ units?: Array<{ speciesLabel: string }> }> }>(
			page.request,
			authSession.accessToken,
			'/farm-records/profile',
		);
		expect(
			profile.sites.some((site) => site.units?.some((unit) => unit.speciesLabel === 'Cải ngọt')),
		).toBe(true);
	});

	test('sửa hồ sơ từ /profile/info bằng hội thoại, có diff cũ→mới và cập nhật lại màn cá nhân', async ({
		page,
		authSession,
	}) => {
		await page.goto('/profile/info');
		await page.getByRole('button', { name: /Nói để sửa thông tin/ }).click();
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page.getByText(/muốn sửa thông tin nào của hồ sơ hộ/i)).toBeVisible();

		const updated = await sendAssistantMessage(page, 'Nhà tôi có trẻ nhỏ, muốn bán ra thị trường');
		expect(updated.body.kind).toBe('PROPOSAL');
		await expect(page.getByText('Hồ sơ hộ').first()).toBeVisible();
		await expect(page.getByText('Cũ: —').first()).toBeVisible();

		const confirmPromise = page.waitForResponse((res) =>
			/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(res.url()).pathname),
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		expect((await confirmPromise).status()).toBe(201);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();

		const after = await apiList<{
			household: { goals?: string[]; sensitiveGroups?: string[] };
		}>(page.request, authSession.accessToken, '/households/me');
		expect(after.household.goals).toEqual(['market_sale']);
		expect(after.household.sensitiveGroups).toEqual(['children']);

		await page.goto('/profile/info');
		await expect(page.getByText('Bán ra thị trường')).toBeVisible();
		await expect(page.getByText('Trẻ nhỏ')).toBeVisible();
	});

	test('sửa hồ sơ hộ thiếu slot → sửa trường → xác nhận, trước xác nhận DB chưa đổi', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		const started = await sendAssistantMessage(page, 'Tôi muốn sửa thông tin cá nhân');
		expect(started.response.status()).toBe(200);
		expect(started.body.kind).toBe('CLARIFY');
		expect(started.body.captureSessionId).toBeTruthy();
		expect(String(started.body.clarification?.question ?? '')).toContain(
			'Bạn muốn sửa thông tin nào của hồ sơ hộ',
		);

		const proposal = await sendAssistantMessage(page, 'Nhà tôi có trẻ nhỏ, muốn bán ra thị trường');
		expect(proposal.body.kind).toBe('PROPOSAL');
		expect(proposal.body.captureSessionId).toBe(started.body.captureSessionId);
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Mục tiêu: Bán ra thị trường').first()).toBeVisible();
		await expect(page.getByText('Nhóm cần chú ý: Trẻ nhỏ').first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Nghe đọc thẻ xác nhận' })).toBeVisible();

		const before = await apiList<{
			household: { goals?: string[]; sensitiveGroups?: string[] };
		}>(page.request, authSession.accessToken, '/households/me');
		expect(before.household.goals ?? []).toEqual([]);
		expect(before.household.sensitiveGroups ?? []).toEqual([]);

		await page.getByRole('button', { name: 'Sửa', exact: true }).click();
		await expect(page.getByText('Chọn thông tin cần sửa')).toBeVisible();
		await page.getByRole('button', { name: 'Nhóm cần chú ý Trẻ nhỏ' }).click();
		await expect(page.getByText(/Đang sửa: Nhóm cần chú ý/)).toBeVisible();
		await page.getByRole('button', { name: 'Người cao tuổi', exact: true }).click();
		const correctPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/correct-field$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Xong', exact: true }).click();
		expect((await correctPromise).status()).toBe(201);
		await expect(page.getByText('Nhóm cần chú ý: Người cao tuổi').first()).toBeVisible();
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();

		const stillBefore = await apiList<{
			household: { goals?: string[]; sensitiveGroups?: string[] };
		}>(page.request, authSession.accessToken, '/households/me');
		expect(stillBefore.household.goals ?? []).toEqual([]);
		expect(stillBefore.household.sensitiveGroups ?? []).toEqual([]);

		const confirmPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		expect((await confirmPromise).status()).toBe(201);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();

		const after = await apiList<{
			household: { goals?: string[]; sensitiveGroups?: string[] };
		}>(page.request, authSession.accessToken, '/households/me');
		expect(after.household.goals).toEqual(['market_sale']);
		expect(after.household.sensitiveGroups).toEqual(['elderly']);
	});

	test('hồ sơ hộ stale 409: tải bản mới nhất rồi xác nhận đúng draft version', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		await sendAssistantMessage(page, 'Tôi muốn sửa thông tin cá nhân');
		const proposal = await sendAssistantMessage(page, 'Nhà tôi có trẻ nhỏ');
		expect(proposal.body.kind).toBe('PROPOSAL');
		const captureSessionId = proposal.body.captureSessionId;
		expect(captureSessionId).toBeTruthy();
		if (!captureSessionId) throw new Error('Missing captureSessionId');
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();

		const headers = { authorization: `Bearer ${authSession.accessToken}` };
		const sessionResponse = await page.request.get(
			`${API_BASE_URL}/capture/sessions/${captureSessionId}`,
			{ headers },
		);
		expect(sessionResponse.ok()).toBe(true);
		const captureSession = (await sessionResponse.json()) as {
			draftVersion: number;
			drafts: Array<{ draftId: string; entityType: string }>;
		};
		const householdDraft = captureSession.drafts.find(
			(draft) => draft.entityType === 'HOUSEHOLD_PROFILE',
		);
		expect(householdDraft?.draftId).toBeTruthy();
		const externalEdit = await page.request.post(
			`${API_BASE_URL}/capture/sessions/${captureSessionId}/correct-field`,
			{
				headers,
				data: {
					draftId: householdDraft?.draftId,
					path: 'goals',
					value: ['market_sale'],
					source: 'user_text',
				},
			},
		);
		expect(externalEdit.status()).toBe(201);

		const staleConfirmPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		expect((await staleConfirmPromise).status()).toBe(409);
		await expect(page.getByText('Bản nháp đã thay đổi ở nơi khác')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Đúng, lưu' })).toBeDisabled();

		const untouched = await apiList<{
			household: { goals?: string[]; sensitiveGroups?: string[] };
		}>(page.request, authSession.accessToken, '/households/me');
		expect(untouched.household.goals ?? []).toEqual([]);
		expect(untouched.household.sensitiveGroups ?? []).toEqual([]);

		const reloadPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'GET',
		);
		await page.getByRole('button', { name: 'Xem bản mới nhất' }).click();
		expect((await reloadPromise).status()).toBe(200);
		await expect(page.getByText('Mục tiêu: Bán ra thị trường').first()).toBeVisible();

		const confirmPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		const confirmResponse = await confirmPromise;
		expect(confirmResponse.status()).toBe(201);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();

		const after = await apiList<{
			household: { goals?: string[]; sensitiveGroups?: string[] };
		}>(page.request, authSession.accessToken, '/households/me');
		expect(after.household.goals).toEqual(['market_sale']);
		expect(after.household.sensitiveGroups).toEqual(['children']);
	});

	test('onboarding từ /ai thiếu quy mô → chip → Để sau → sửa bằng chip → xác nhận, hồ sơ + farm/unit đúng', async ({
		page,
		authSession,
	}) => {
		await page.goto('/ai');
		await expect(page).toHaveURL(/\/voice/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');

		const started = await sendAssistantMessage(
			page,
			'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình',
		);
		expect(started.response.status()).toBe(200);
		expect(started.body.kind).toBe('CLARIFY');
		expect(started.body.captureSessionId).toBeTruthy();
		await expect(page.getByText(/trồng hoặc nuôi quy mô/)).toBeVisible();

		const scaleResponse = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: '~20 m²', exact: true }).click();
		expect((await scaleResponse).status()).toBe(200);
		await expect(page.getByText(/mục tiêu nào/i)).toBeVisible();

		const goalsSkipResponse = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Để sau', exact: true }).last().click();
		expect((await goalsSkipResponse).status()).toBe(200);
		await expect(page.getByText(/ai cần chú ý/i)).toBeVisible();

		const groupsSkipResponse = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Để sau', exact: true }).last().click();
		expect((await groupsSkipResponse).status()).toBe(200);

		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Mục tiêu: ?', { exact: true })).toBeVisible();
		await expect(page.getByText('Nhóm cần chú ý: ?', { exact: true })).toBeVisible();
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/sites'),
		).toHaveLength(0);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);

		await page.getByRole('button', { name: 'Sửa', exact: true }).click();
		await expect(page.getByText('Chọn thông tin cần sửa')).toBeVisible();
		await page.getByRole('button', { name: /Mục tiêu/ }).click();
		await expect(page.getByText(/Đang sửa: Mục tiêu/)).toBeVisible();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: 'Bán ra thị trường', exact: true })
			.click();
		const correctPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/correct-field$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Xong', exact: true }).click();
		expect((await correctPromise).status()).toBe(201);
		await expect(page.getByText('Mục tiêu: Bán ra thị trường').first()).toBeVisible();
		await expect(page.getByText('Nhóm cần chú ý: ?', { exact: true })).toBeVisible();

		const confirmPromise = page.waitForResponse(
			(res) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(res.url()).pathname) &&
				res.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		const confirmResponse = await confirmPromise;
		expect(confirmResponse.status()).toBe(201);
		const commit = (await confirmResponse.json()) as {
			status: string;
			createdRefs: Array<{ entityType: string }>;
		};
		expect(commit.status).toBe('COMMITTED');
		expect(commit.createdRefs.map((ref) => ref.entityType)).toEqual(
			expect.arrayContaining(['HOUSEHOLD_PROFILE', 'SITE', 'PRODUCTION_UNIT', 'EVENT_LOG']),
		);
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Về Trang chủ' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hỏi AI tiếp' })).toBeVisible();

		const after = await apiList<{
			household: {
				provinceCode: string;
				communeCode: string;
				goals?: string[];
				sensitiveGroups?: string[];
			};
		}>(page.request, authSession.accessToken, '/households/me');
		expect(after.household).toMatchObject({
			provinceCode: '01',
			communeCode: '00004',
			goals: ['market_sale'],
			sensitiveGroups: [],
		});

		const profile = await apiList<{
			sites: Array<{
				name?: string;
				areaM2?: number | null;
				units?: Array<{ speciesLabel: string; catalogStatus?: string }>;
			}>;
		}>(page.request, authSession.accessToken, '/farm-records/profile');
		expect(profile.sites).toHaveLength(1);
		expect(profile.sites[0]).toMatchObject({ name: 'Luống Cải ngọt', areaM2: 20 });
		expect(profile.sites[0]?.units).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ speciesLabel: 'Cải ngọt', catalogStatus: 'VERIFIED' }),
			]),
		);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(1);
	});

	test('hỏi kiến thức giữa onboarding trả lời RAG, giữ draft và tiếp tục bằng chip', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		const started = await sendAssistantMessage(
			page,
			'Khai báo sản xuất: tôi trồng cải ngọt ở Hà Nội, Ba Đình',
		);
		expect(started.body.kind).toBe('CLARIFY');
		expect(started.body.captureSessionId).toBeTruthy();

		const kb = await sendAssistantMessage(page, 'Sâu tơ trên cải ngọt xử lý thế nào?');
		expect(kb.response.status()).toBe(200);
		expect(kb.body.kind).toBe('ANSWER');
		expect(kb.body.answer?.answerKind).toBe('GROUNDED');
		expect(String(kb.body.answer?.text ?? '')).toContain('còn bản nháp hồ sơ chưa lưu');
		await expect(page.locator('[data-answer-kind="GROUNDED"]').first()).toBeVisible();

		const nextPromise = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: '~10 m²', exact: true }).click();
		expect((await nextPromise).status()).toBe(200);
		await expect(page.getByText(/mục tiêu nào/i)).toBeVisible();
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/sites'),
		).toHaveLength(0);
	});

	test('Dùng ngay hỏi tối đa 2 câu rồi trả lời bằng chip, không tạo bản nháp', async ({
		page,
		authSession,
	}) => {
		await openVoiceAssistant(page);
		const first = await sendAssistantMessage(page, 'Dùng ngay: cây của tôi bị sâu, xử lý thế nào?');
		expect(first.response.status()).toBe(200);
		expect(first.body.kind).toBe('CLARIFY');
		expect(String(first.body.clarification?.question ?? '')).toMatch(/trồng cây gì/i);
		expect(first.body.captureSessionId).toBeUndefined();

		const second = await sendAssistantMessage(page, 'cải ngọt');
		expect(second.body.kind).toBe('CLARIFY');
		expect(String(second.body.clarification?.question ?? '')).toMatch(/bao lâu/i);
		expect(second.body.captureSessionId).toBeUndefined();

		const answerPromise = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Trả lời luôn', exact: true }).last().click();
		const answerResponse = await answerPromise;
		expect(answerResponse.status()).toBe(200);
		const answer = (await assistantBody(answerResponse)) as {
			kind: string;
			captureSessionId?: string;
			answer?: { answerKind?: string };
		};
		expect(answer.kind).toBe('ANSWER');
		expect(answer.answer?.answerKind).toBe('GROUNDED');
		expect(answer.captureSessionId).toBeUndefined();
		await expect(page.locator('[data-answer-kind="GROUNDED"]').first()).toBeVisible();
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/sites'),
		).toHaveLength(0);
	});
});
