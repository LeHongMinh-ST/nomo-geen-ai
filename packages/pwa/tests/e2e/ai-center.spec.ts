import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { API_BASE_URL, isApiResponse } from './helpers';

async function apiList<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
	const response = await request.get(`${API_BASE_URL}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as T;
}

async function sendChat(page: Page, text: string) {
	const input = page.getByRole('textbox', { name: 'Nhắn cho NomoGreen…' });
	await expect(input).toBeVisible();
	await input.fill(text);
	const responsePromise = page.waitForResponse((response) =>
		isApiResponse(response, '/assistant/messages', 'POST'),
	);
	await page.getByRole('button', { name: 'Gửi', exact: true }).click();
	const response = await responsePromise;
	return { response, body: await response.json() };
}

async function openHistoryConversation(page: Page) {
	await page.getByRole('button', { name: 'Lịch sử hội thoại' }).click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('heading', { name: 'Lịch sử hội thoại' })).toBeVisible();
	const item = sheet.getByRole('button', { name: /Hội thoại/ }).first();
	await expect(item).toBeVisible();
	await item.click();
}

test.describe('AI Center /ai thật qua Assistant API', () => {
	test('khai báo trồng cải qua chat: chưa lưu trước xác nhận, sửa được, xác nhận rồi reload vẫn còn', async ({
		page,
		authSession,
	}) => {
		await page.goto('/ai');
		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();

		const { response, body } = await sendChat(
			page,
			'Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2',
		);
		expect(response.status()).toBe(200);
		expect(body.kind).toBe('PROPOSAL');
		expect(body.conversationId).toBeTruthy();
		expect(body.captureSessionId).toBeTruthy();

		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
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
		await page.getByRole('button', { name: /Tên khu vực/ }).click();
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
		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();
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

	test('khai báo hồ sơ vườn qua chat: trường + nguồn, chỉ lưu sau xác nhận', async ({
		page,
		authSession,
	}) => {
		await page.goto('/ai');
		const started = await sendChat(
			page,
			'Khai báo hồ sơ vườn: diện tích 50 m2, đất thịt, nguồn nước giếng khoan',
		);
		expect(started.body.kind).toBe('CLARIFY');
		await expect(page.getByText('Bạn muốn đặt tên hồ sơ vườn là gì?')).toBeVisible();
		const named = await sendChat(page, 'Vườn nhà Lan');
		expect(named.body.kind).toBe('CLARIFY');
		await expect(page.getByText('Vườn của bạn ở tỉnh và xã nào ạ?')).toBeVisible();
		const proposal = await sendChat(page, 'Hà Nội, Ba Đình');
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

	test('hỏi KB: ANSWER có nguồn/chunkId/disclaimer, nghe đọc TTS thật, reload xem lại từ lịch sử', async ({
		page,
	}) => {
		await page.addInitScript(() => {
			const played: string[] = [];
			Object.defineProperty(window, '__ngPlayedAudio', { value: played, configurable: true });
			HTMLMediaElement.prototype.play = function play() {
				played.push(this.src);
				return Promise.resolve();
			};
		});
		await page.goto('/ai');
		const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
		const { response, body } = await sendChat(page, question);
		expect(response.status()).toBe(200);
		expect(body.kind).toBe('ANSWER');
		expect(body.answer.answerKind).toBe('GROUNDED');
		const citation = (
			body.answer.citations as Array<{ title: string; chunkId?: string; version: number }>
		).find((item) => item.title === 'Phòng trừ sâu tơ trên cải ngọt');
		expect(citation?.chunkId).toBeTruthy();
		if (!citation?.chunkId) throw new Error('Missing grounded citation chunkId');

		await expect(page.getByText('GROUNDED · Có nguồn đã duyệt')).toBeVisible();
		await expect(page.getByText(citation.title).first()).toBeVisible();
		await expect(page.getByText(`Mã đoạn: ${citation.chunkId}`)).toBeVisible();
		await expect(page.getByText(/Thông tin mang tính tham khảo/)).toBeVisible();

		const ttsPromise = page.waitForResponse((res) => isApiResponse(res, '/speech/tts', 'POST'));
		await page.getByRole('button', { name: 'Nghe đọc' }).click();
		const ttsResponse = await ttsPromise;
		expect(ttsResponse.status()).toBe(200);
		const ttsBody = (await ttsResponse.json()) as { audio: { url: string; mediaId: string } };
		expect(ttsBody.audio.url).toContain('/api/v1/media-assets/');
		await expect
			.poll(() =>
				page.evaluate((mediaId: string) => {
					const played = Reflect.get(window, '__ngPlayedAudio');
					return (
						Array.isArray(played) &&
						played.some((src) => typeof src === 'string' && src.includes(mediaId))
					);
				}, ttsBody.audio.mediaId),
			)
			.toBe(true);

		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();
		await openHistoryConversation(page);
		await expect(page.getByText(question).first()).toBeVisible();
		await expect(page.getByText('GROUNDED · Có nguồn đã duyệt')).toBeVisible();
		await expect(page.getByText(`Mã đoạn: ${citation.chunkId}`)).toBeVisible();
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
		await page.goto('/ai');
		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();

		await page.getByRole('button', { name: 'Nói bằng giọng nói' }).click();
		await expect(page.getByText(/Chưa được cấp quyền mic/)).toBeVisible();
		await expect(page.getByRole('textbox', { name: 'Nhắn cho NomoGreen…' })).toBeEnabled();

		const first = await sendChat(page, 'Hôm nay tôi vừa trồng 1 luống rau cải');
		expect(first.response.status()).toBe(200);
		expect(first.body.kind).toBe('CLARIFY');
		expect(first.body.captureSessionId).toBeTruthy();
		const options = (
			first.body.clarification.options as Array<{ value: string; label: string }>
		).map((option) => option.label);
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
		const nextBody = await nextResponse.json();
		expect(nextBody.kind).toBe('PROPOSAL');
		expect(nextBody.conversationId).toBe(first.body.conversationId);
		expect(nextBody.captureSessionId).toBe(first.body.captureSessionId);
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Chưa lưu', { exact: true })).toBeVisible();

		await page.getByRole('button', { name: 'Hội thoại mới' }).click();
		const blocked = await sendChat(page, 'Phun thuốc cho cải ngọt liều bao nhiêu?');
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
		await page.goto('/ai');
		const input = page.getByRole('textbox', { name: 'Nhắn cho NomoGreen…' });
		await input.fill('Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2');
		await page.getByRole('button', { name: 'Gửi', exact: true }).click();
		await expect(page.getByText('Chưa gửi được')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();

		const retryPromise = page.waitForResponse((res) =>
			isApiResponse(res, '/assistant/messages', 'POST'),
		);
		await page.getByRole('button', { name: 'Thử lại' }).click();
		const retryResponse = await retryPromise;
		expect(retryResponse.status()).toBe(200);
		expect((await retryResponse.json()).kind).toBe('PROPOSAL');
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

	test('mở /ai?q=... đã encode từ Home tự gửi câu hỏi và hiển thị câu trả lời', async ({
		page,
	}) => {
		const question = 'Sâu tơ trên cải ngọt xử lý thế nào?';
		await page.goto(`/ai?q=${encodeURIComponent(question)}`);

		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();
		await expect(page.getByText(question).first()).toBeVisible();
		await expect(page.getByText('GROUNDED · Có nguồn đã duyệt')).toBeVisible();
		await expect(page.getByText(/Mã đoạn:/).first()).toBeVisible();
	});

	test('/ai?q rỗng hoặc chỉ khoảng trắng không gửi câu hỏi', async ({ page }) => {
		const messageRequests: string[] = [];
		page.on('request', (request) => {
			if (new URL(request.url()).pathname === '/api/v1/assistant/messages') {
				messageRequests.push(request.url());
			}
		});
		await page.goto('/ai?q=%20%20');
		await page.waitForLoadState('networkidle');

		await expect(page.getByText('Bắt đầu trò chuyện')).toBeVisible();
		await expect(page.getByText('Thử một câu:')).toBeVisible();
		expect(messageRequests).toHaveLength(0);
	});
});

test.describe('Hồ sơ hộ bằng hội thoại (onboarding + sửa từ Cá nhân)', () => {
	test('onboarding bằng hội thoại tạo hồ sơ hộ + vườn/đơn vị sau xác nhận', async ({
		page,
		authSession,
	}) => {
		await page.goto('/ai');
		const started = await sendChat(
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
		await expect(page).toHaveURL(/\/ai\?q=/);
		await expect(page.getByText(/muốn sửa thông tin nào của hồ sơ hộ/i)).toBeVisible();

		const updated = await sendChat(page, 'Nhà tôi có trẻ nhỏ, muốn bán ra thị trường');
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
});
