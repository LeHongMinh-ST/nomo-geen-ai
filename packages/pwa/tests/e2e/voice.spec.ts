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

async function openTyping(page: Page) {
	const input = page.getByRole('textbox', { name: 'Nhập điều cô muốn nói' });
	if (!(await input.isVisible())) {
		await page.getByRole('button', { name: 'Gõ chữ thay vì nói' }).click();
	}
	await expect(input).toBeVisible();
	return input;
}

test.describe('Home dashboard', () => {
	test('hiển thị thời tiết, câu hỏi gợi ý, lọc tin tức và điều hướng giọng nói', async ({
		page,
	}) => {
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		const newsResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/news', 'GET'),
		);
		await page.goto('/home');
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Thời tiết hôm nay' })).toBeVisible();
		const weather = await (await weatherResponse).json();
		const news = await (await newsResponse).json();
		if (weather.available && weather.snapshot) {
			const temp = weather.snapshot.current?.temperature_2m;
			const humidity = weather.snapshot.current?.relative_humidity_2m;
			const tempLabel = Number.isInteger(temp) ? String(temp) : temp.toFixed(1);
			await expect(page.getByText(`${tempLabel}°C`)).toBeVisible();
			await expect(page.getByText(`Độ ẩm ${humidity}%`).first()).toBeVisible();
		} else {
			await expect(page.getByText('Chưa cập nhật được thời tiết cho địa bàn này.')).toBeVisible();
		}
		await expect(page.getByText('Nắng nhẹ · Độ ẩm 75%')).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Chụp ảnh', exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Hỏi bằng giọng nói' })).toHaveCount(0);

		await page.locator('summary', { hasText: 'Tin tức nhà nông' }).click();
		await page.getByRole('button', { name: 'Kỹ thuật', exact: true }).click();
		await expect(page.getByText('Chưa có tin tức')).toBeVisible();
		await expect(page.getByText('Giá bắp cải chợ Đông Anh tăng trước Tết')).toHaveCount(0);

		await page.getByRole('button', { name: 'Mới nhất', exact: true }).click();
		if (news.length > 0) {
			await expect(page.getByText(news[0].title)).toBeVisible();
		}
		await page.getByRole('link', { name: 'Nói', exact: true }).click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
	});

	test('câu hỏi gợi ý mở màn nói chuyện và trả lời qua Advisory API sau khi dừng nói', async ({
		page,
	}) => {
		await page.goto('/home');
		await page.getByRole('link', { name: 'Lá cà chua bị vàng là sao?' }).click();
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page.getByText('Đang nghe cô nói…')).toBeVisible();

		const askPromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === '/api/v1/advisory/questions' &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Dừng ghi âm và gửi' }).click();
		expect((await askPromise).status()).toBe(201);
		await expect(page.getByRole('article')).toBeVisible();
		await expect(page.getByText(/(GROUNDED|FALLBACK|ESCALATE|REFUSED) ·/)).toBeVisible();
		await page.getByRole('button', { name: 'Về trang chủ' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});
});

test.describe('Voice log thật qua Capture API', () => {
	test('luồng 0-text: mic → ASR → xác nhận → FarmRecords + CAPTURE_SAVED', async ({
		page,
		authSession,
	}) => {
		await page.goto('/voice');
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
		await expect(page.getByText('Đang nghe cô nói…')).toBeVisible();
		await page.waitForTimeout(400);

		const uploadPromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === '/api/v1/speech/asr/upload' &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Dừng ghi âm và gửi' }).click();
		const uploadResponse = await uploadPromise;
		expect(uploadResponse.status()).toBe(201);
		expect((await uploadResponse.json()).transcript).toBe('Hôm nay trồng 1 luống cải ngọt');

		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Loại khu vực: Luống').first()).toBeVisible();
		await expect(page.getByText('Loài: Cải ngọt').first()).toBeVisible();
		await expect(page.getByText('Giọng nói').first()).toBeVisible();
		await expect(page.getByText('Mặc định').first()).toBeVisible();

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
		expect((await confirmPromise).status()).toBe(201);
		const confirmBody = await (await confirmPromise).json();
		await expect(page.getByRole('heading', { name: 'Đã lưu vào nhật ký' })).toBeVisible();
		expect(confirmBody.createdRefs.map((ref: { entityType: string }) => ref.entityType)).toEqual(
			expect.arrayContaining(['SITE', 'PRODUCTION_UNIT', 'EVENT_LOG']),
		);

		const events = await apiList<Array<Record<string, unknown>>>(
			page.request,
			authSession.accessToken,
			'/farm-records/events',
		);
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({
			eventType: 'PLANTING',
			source: 'VOICE_CAPTURE',
			payload: { note: 'Hôm nay trồng 1 luống cải ngọt' },
		});

		await expect
			.poll(
				() => waitForCaptureSaved(page.request, authSession.accessToken, confirmBody.sessionId),
				{
					timeout: 10_000,
				},
			)
			.toBe(true);
	});

	test('chữ + chip tạo nháp có nguồn, sửa trường qua correct-field rồi lưu', async ({
		page,
		authSession,
	}) => {
		await page.goto('/voice');
		const input = await openTyping(page);
		await input.fill('Hôm nay tôi vừa trồng 1 luống rau cải');

		const turnPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/turns$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		const turnResponse = await turnPromise;
		expect(turnResponse.status()).toBe(201);
		const turnBody = await turnResponse.json();
		const fieldSources = turnBody.drafts.flatMap(
			(draft: { fieldProvenance: Array<{ source: string }> }) =>
				draft.fieldProvenance.map((entry) => entry.source),
		);
		expect(fieldSources).toContain('user_text');

		await expect(page.getByText('Bạn muốn trồng loại cây nào?')).toBeVisible();
		const optionLabels = (turnBody.options as Array<{ label: string }>).map(
			(option) => option.label,
		);
		expect(optionLabels).toHaveLength(5);
		for (const label of optionLabels) {
			await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
		}
		await page.getByRole('button', { name: 'Cải ngọt' }).click();

		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Loài: Cải ngọt').first()).toBeVisible();
		await expect(page.getByText('Đã chọn').first()).toBeVisible();
		await expect(page.getByText('Gõ tay').first()).toBeVisible();
		await expect(page.getByText('Mặc định').first()).toBeVisible();

		await page.getByRole('button', { name: 'Sửa Khu vực' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.getByRole('textbox', { name: 'Hoặc nhập khác' }).fill('Luống cải kiểm thử');
		await page.getByRole('button', { name: 'Xong' }).click();
		await expect(page.getByText('Tên: Luống cải kiểm thử')).toBeVisible();

		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);

		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByRole('heading', { name: 'Đã lưu vào nhật ký' })).toBeVisible();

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
		await expect
			.poll(() => waitForCaptureSaved(page.request, authSession.accessToken), {
				timeout: 10_000,
			})
			.toBe(true);
	});

	test('stale confirm nhận 409, UI hiện bản mới nhất rồi lưu đúng một lần', async ({
		page,
		authSession,
	}) => {
		await page.goto('/voice');
		const input = await openTyping(page);
		await input.fill('Hôm nay tôi vừa trồng 1 luống rau cải');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByText('Bạn muốn trồng loại cây nào?')).toBeVisible();

		const chipPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/turns$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		const chipResponse = await chipPromise;
		expect(chipResponse.status()).toBe(201);
		const chipBody = await chipResponse.json();
		const unitDraft = chipBody.drafts.find(
			(draft: { entityType: string }) => draft.entityType === 'PRODUCTION_UNIT',
		) as { draftId: string } | undefined;
		if (!unitDraft) throw new Error('Missing production unit draft');
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();

		const externalEdit = await apiPost<{ draftVersion: number }>(
			page.request,
			authSession.accessToken,
			`/capture/sessions/${chipBody.sessionId}/correct-field`,
			{
				draftId: unitDraft.draftId,
				path: 'speciesId',
				value: 'Cà chua',
				source: 'user_text',
			},
		);
		expect(externalEdit.status).toBe(201);
		expect(externalEdit.body.draftVersion).toBe(3);

		const confirmPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/confirm$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		const staleResponse = await confirmPromise;
		expect(staleResponse.status()).toBe(409);
		expect((await staleResponse.json()).code).toBe('DRAFT_VERSION_CONFLICT');
		await expect(page.getByText('Bản nháp đã thay đổi ở nơi khác')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Đúng, lưu' })).toBeDisabled();

		await page.getByRole('button', { name: 'Xem bản mới nhất' }).click();
		await expect(page.getByText('Bản nháp v3')).toBeVisible();
		const speciesLine = page.getByText('Loài: Cà chua').first();
		await expect(speciesLine).toBeVisible();
		await expect(speciesLine.locator('..')).toContainText('Gõ tay');
		await expect(speciesLine.locator('..')).not.toContainText('Đã chọn');
		await expect(page.getByText('Bản nháp đã thay đổi ở nơi khác')).toHaveCount(0);

		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByRole('heading', { name: 'Đã lưu vào nhật ký' })).toBeVisible();

		const events = await apiList<Array<Record<string, unknown>>>(
			page.request,
			authSession.accessToken,
			'/farm-records/events',
		);
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({ eventType: 'PLANTING', source: 'VOICE_CAPTURE' });
	});

	test('sửa hoạt động chăm sóc bằng chip ghi nguồn user_chip', async ({ page, authSession }) => {
		const token = authSession.accessToken;
		const seeded = await apiPost<{ sessionId: string }>(page.request, token, '/capture/sessions', {
			screen: 'voice',
		});
		expect(seeded.status).toBe(201);
		const seedText = await apiPost<{
			state: string;
			options?: Array<{ value: string; label: string }>;
		}>(page.request, token, `/capture/sessions/${seeded.body.sessionId}/turns`, {
			clientTurnId: 'care-seed-text',
			modality: 'TEXT',
			text: 'Hôm nay trồng 1 luống rau cải',
		});
		expect(seedText.status).toBe(201);
		const cabbage = seedText.body.options?.find((option) => option.label === 'Cải ngọt');
		if (!cabbage) throw new Error('Missing Cải ngọt option');
		const seedChip = await apiPost<{ state: string; draftVersion: number }>(
			page.request,
			token,
			`/capture/sessions/${seeded.body.sessionId}/turns`,
			{
				clientTurnId: 'care-seed-chip',
				modality: 'CHIP',
				chip: { slot: 'species', value: cabbage.value, label: cabbage.label },
			},
		);
		expect(seedChip.status).toBe(201);
		expect(seedChip.body.state).toBe('CONFIRMING');
		const seedConfirm = await apiPost<{ commitId: string }>(
			page.request,
			token,
			`/capture/sessions/${seeded.body.sessionId}/confirm`,
			{
				draftVersion: seedChip.body.draftVersion,
				idempotencyKey: `care-seed-${Date.now()}`,
			},
		);
		expect(seedConfirm.status).toBe(201);

		await page.goto('/voice');
		const input = await openTyping(page);
		await input.fill('Hôm nay tưới nước cho luống cải ngọt');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		const wateringLine = page.getByText('Sự kiện: Tưới').first();
		await expect(wateringLine).toBeVisible();
		await expect(wateringLine.locator('..')).toContainText('Gõ tay');

		await page.getByRole('button', { name: 'Sửa Nhật ký' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.getByRole('button', { name: 'Làm cỏ', exact: true }).click();
		const correctPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/correct-field$/.test(
					new URL(response.url()).pathname,
				) && response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Xong' }).click();
		const correctResponse = await correctPromise;
		expect(correctResponse.status()).toBe(201);
		const correctBody = await correctResponse.json();
		const eventProvenance = correctBody.drafts[0].fieldProvenance.find(
			(entry: { path: string }) => entry.path === 'eventType',
		);
		expect(eventProvenance).toMatchObject({
			path: 'eventType',
			value: 'weeding',
			source: 'user_chip',
		});
		const weedingLine = page.getByText('Sự kiện: Làm cỏ').first();
		await expect(weedingLine).toBeVisible();
		await expect(weedingLine.locator('..')).toContainText('Đã chọn');
		await expect(weedingLine.locator('..')).not.toContainText('Gõ tay');
	});

	test('Hủy gọi POST /capture/sessions/:id/cancel và reset màn hình', async ({
		page,
		authSession,
	}) => {
		await page.goto('/voice');
		const input = await openTyping(page);
		await input.fill('Hôm nay tôi vừa trồng 1 luống rau cải');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByText('Bạn muốn trồng loại cây nào?')).toBeVisible();
		await page.getByRole('button', { name: 'Cải ngọt' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();

		const cancelPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/capture\/sessions\/[^/]+\/cancel$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Hủy', exact: true }).click();
		const cancelResponse = await cancelPromise;
		expect(cancelResponse.status()).toBe(200);
		expect((await cancelResponse.json()).state).toBe('DISCARDED');
		await expect(page.getByText('Đang nghe cô nói…')).toBeVisible();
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
			text: 'Hôm nay trồng cải ngọt',
		});
		expect(turn.status).toBe(201);
		expect(turn.body.state).toBe('CONFIRMING');

		const idempotencyKey = `e2e-idempotency-${Date.now()}`;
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

	test('hành động dùng thuốc ngoài whitelist bị chặn theo phản hồi backend', async ({
		page,
		authSession,
	}) => {
		await page.goto('/voice');
		let input = await openTyping(page);
		await input.fill('Phun thuốc trừ sâu cho luống cải');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();

		await expect(page.getByText('Chưa lưu — hành động ngoài phạm vi')).toBeVisible();
		await expect(
			page.getByText(/Thao tác dùng thuốc, bón phân hoặc hóa chất chưa được hỗ trợ/),
		).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toHaveCount(0);
		expect(
			await apiList<unknown[]>(page.request, authSession.accessToken, '/farm-records/events'),
		).toHaveLength(0);

		await page.getByRole('button', { name: 'Nói lại' }).click();
		input = await openTyping(page);
		await input.fill('Hôm nay trồng cải ngọt và phun thuốc trừ sâu');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		await expect(
			page.getByText('Yêu cầu dùng thuốc/bón phân/hóa chất chưa được lưu.').first(),
		).toBeVisible();
	});
});

test.describe('Voice setup', () => {
	test('trả lời 4 câu bằng giọng nói mẫu rồi xem tóm tắt và vào trang chủ', async ({ page }) => {
		await page.goto('/setup');
		await expect(
			page.getByRole('heading', { level: 1, name: 'Thiết lập bằng giọng nói' }),
		).toBeVisible();
		await expect(page.getByText('Câu 1/4 · Chỉ cần nói, NomoGreen tự ghi')).toBeVisible();

		for (let step = 1; step <= 4; step += 1) {
			await page.getByRole('button', { name: 'Bấm để trả lời bằng giọng nói' }).click();
			await expect(page.getByText('Đang nghe cô nói… bấm để dừng')).toBeVisible();
			await page.getByRole('button', { name: 'Dừng và ghi câu trả lời' }).click();
			if (step < 4) {
				await expect(
					page.getByText(`Câu ${step + 1}/4 · Chỉ cần nói, NomoGreen tự ghi`),
				).toBeVisible();
			}
		}

		await expect(page).toHaveURL(/\/setup\/done$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Xong rồi, cô Lan!' })).toBeVisible();
		await expect(page.getByText('Xã Uy Nỗ, Đông Anh')).toBeVisible();
		await expect(page.getByText('Vườn rau khoảng 1/3 sào')).toBeVisible();
		await expect(page.getByText('Gà ta · 30 con')).toBeVisible();
		await expect(page.getByText('Ao cá')).toBeVisible();

		await page.getByRole('button', { name: 'Vào trang chủ' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});

	test('gõ chữ câu trả lời và Bỏ qua quay về trang chủ', async ({ page }) => {
		await page.goto('/setup');
		await page.getByRole('button', { name: 'Bỏ qua' }).click();
		await expect(page).toHaveURL(/\/home$/);

		await page.goto('/setup');
		await page.getByRole('button', { name: 'Gõ chữ thay vì nói' }).click();
		await page.getByRole('textbox', { name: 'Nhập câu trả lời' }).fill('Thôn 1, Mê Linh, Hà Nội');
		await page.getByRole('button', { name: 'Gửi câu trả lời' }).click();
		await expect(page.getByText('Câu 2/4 · Chỉ cần nói, NomoGreen tự ghi')).toBeVisible();
		await expect(page.getByText('Thôn 1, Mê Linh, Hà Nội').first()).toBeVisible();
	});
});
