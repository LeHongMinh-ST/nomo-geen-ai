import { deflateSync } from 'node:zlib';
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { test } from './fixtures';
import { API_BASE_URL, isApiResponse } from './helpers';

function crc32(buffer: Buffer): number {
	let crc = 0xffffffff;
	for (const byte of buffer) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit += 1) {
			crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length, 0);
	const typeBuffer = Buffer.from(type, 'ascii');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
	return Buffer.concat([length, typeBuffer, data, crc]);
}

function buildPng(width: number, height: number, noisy: boolean): Buffer {
	const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8;
	ihdr[9] = 2;
	const rowSize = 1 + width * 3;
	const raw = Buffer.alloc(rowSize * height);
	for (let y = 0; y < height; y += 1) {
		const rowOffset = y * rowSize;
		raw[rowOffset] = 0;
		for (let x = 0; x < width; x += 1) {
			const offset = rowOffset + 1 + x * 3;
			if (noisy) {
				raw[offset] = (x * 37 + y * 17 + ((x * y) % 251)) % 256;
				raw[offset + 1] = (x * 13 + y * 29 + ((x + y * 3) % 241)) % 256;
				raw[offset + 2] = (x * 7 + y * 23 + ((x * 5 + y) % 233)) % 256;
			} else {
				raw[offset] = 120;
				raw[offset + 1] = 180;
				raw[offset + 2] = 90;
			}
		}
	}
	return Buffer.concat([
		signature,
		pngChunk('IHDR', ihdr),
		pngChunk('IDAT', deflateSync(raw)),
		pngChunk('IEND', Buffer.alloc(0)),
	]);
}

const largePhoto = buildPng(160, 120, true);
const tinyPhoto = buildPng(8, 8, false);

interface DiagnosisCaseJson {
	caseId: string;
	status: string;
	unitId: string | null;
	originConversationId: string | null;
	mediaIds: string[];
	candidates: Array<{ label: string; confidence: number }>;
	errorCode: string | null;
	disclaimer: string;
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
	return { response, body: (await response.json()) as Record<string, unknown> };
}

async function openPhotoSheet(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toBeVisible();
}

async function chooseGalleryPhoto(page: Page, name: string, buffer: Buffer): Promise<void> {
	const dialog = page.getByRole('dialog');
	const chooserPromise = page.waitForEvent('filechooser');
	await dialog.getByRole('button', { name: 'Chọn ảnh từ thư viện' }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({ name, mimeType: 'image/png', buffer });
	await expect(dialog.getByRole('button', { name: 'Dùng ảnh này' })).toBeVisible();
}

async function apiList<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
	const response = await request.get(`${API_BASE_URL}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as T;
}

async function readOutbox(page: Page): Promise<Array<Record<string, unknown>>> {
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

async function openHistoryConversation(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Lịch sử hội thoại' }).click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('heading', { name: 'Lịch sử hội thoại' })).toBeVisible();
	const item = sheet.getByRole('button', { name: /Hội thoại/ }).first();
	await expect(item).toBeVisible();
	await item.click();
}

test.describe('AI Center /ai — chẩn đoán ảnh trong hội thoại (G-12)', () => {
	test('gửi ảnh từ /ai tạo hội thoại + ca thật, hiện kết quả/nguồn/disclaimer, mở chi tiết ca và health hồ sơ', async ({
		page,
		request,
		authSession,
	}) => {
		expect(largePhoto.length).toBeGreaterThan(10_000);
		await page.goto('/ai');
		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();
		await openPhotoSheet(page);
		await chooseGalleryPhoto(page, 'leaf-healthy.png', largePhoto);

		const conversationPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/advisory/conversations', 'POST'),
		);
		const uploadPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/media-assets', 'POST'),
		);
		const createPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();

		const conversationResponse = await conversationPromise;
		expect(conversationResponse.status()).toBe(201);
		const conversation = (await conversationResponse.json()) as { id: string };
		expect(conversation.id).toBeTruthy();

		const uploadResponse = await uploadPromise;
		expect(uploadResponse.status()).toBe(201);
		const uploaded = (await uploadResponse.json()) as {
			mediaId: string;
			purpose: string;
			status: string;
		};
		expect(uploaded).toMatchObject({ purpose: 'DIAGNOSIS_PHOTO', status: 'READY' });

		const createResponse = await createPromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.mediaIds).toEqual([uploaded.mediaId]);
		expect(created.originConversationId).toBe(conversation.id);
		expect(created.unitId).toBeNull();

		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText(/Nguồn: hồ sơ /).first()).toBeVisible();
		await expect(
			page.getByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeVisible();

		const storedResponse = await request.get(`${API_BASE_URL}/diagnosis/cases/${created.caseId}`, {
			headers: { authorization: `Bearer ${authSession.accessToken}` },
		});
		expect(storedResponse.ok()).toBe(true);
		const stored = (await storedResponse.json()) as DiagnosisCaseJson;
		expect(stored.status).toBe('COMPLETED');
		expect(stored.originConversationId).toBe(conversation.id);
		expect(stored.candidates[0]?.label).toBe('Sâu tơ');

		const profile = await apiList<{
			health: {
				summary: { totalCases: number };
				cases: Array<{ caseId: string; originConversationId: string | null }>;
			};
		}>(request, authSession.accessToken, '/farm-records/profile');
		expect(profile.health.summary.totalCases).toBe(1);
		expect(profile.health.cases[0]).toMatchObject({
			caseId: created.caseId,
			originConversationId: conversation.id,
		});

		await page.getByRole('button', { name: 'Mở chi tiết ca' }).click();
		await expect(page).toHaveURL(new RegExp(`/diagnosis\\?case=${created.caseId}$`));
		await expect(page.getByRole('heading', { level: 1, name: 'Chẩn đoán ảnh' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Nguồn kết quả' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
	});

	test('chọn unit trong hội thoại → ca gắn unitId/originConversationId, health hồ sơ phản ánh, reload/lịch sử vẫn thấy kết quả', async ({
		page,
		request,
		authSession,
	}) => {
		await page.goto('/ai');
		const started = await sendChat(page, 'Hôm nay tôi trồng 1 luống cải ngọt diện tích 10 m2');
		expect(started.body.kind).toBe('PROPOSAL');
		const conversationId = String(started.body.conversationId);
		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByText('Đã lưu', { exact: true })).toBeVisible({ timeout: 15_000 });

		const farmProfile = await apiList<{
			sites: Array<{ units?: Array<{ id: string; speciesLabel: string }> }>;
		}>(request, authSession.accessToken, '/farm-records/profile');
		const unit = farmProfile.sites.flatMap((site) => site.units ?? [])[0];
		expect(unit).toBeTruthy();

		await openPhotoSheet(page);
		const unitCombobox = page.getByRole('dialog').getByRole('button', {
			name: /Gắn đơn vị sản xuất/,
		});
		await unitCombobox.click();
		await page.getByRole('option', { name: /Cải ngọt/ }).click();
		await chooseGalleryPhoto(page, 'leaf-unit.png', largePhoto);

		const createPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();
		const createResponse = await createPromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.unitId).toBe(unit?.id);
		expect(created.originConversationId).toBe(conversationId);

		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();

		const profile = await apiList<{
			health: {
				summary: { totalCases: number; latestCaseId: string | null };
				cases: Array<{
					caseId: string;
					unitId: string | null;
					originConversationId: string | null;
				}>;
			};
		}>(request, authSession.accessToken, '/farm-records/profile');
		expect(profile.health.summary.totalCases).toBe(1);
		expect(profile.health.summary.latestCaseId).toBe(created.caseId);
		expect(profile.health.cases[0]).toMatchObject({
			caseId: created.caseId,
			unitId: unit?.id,
			originConversationId: conversationId,
		});

		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();
		await openHistoryConversation(page);
		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Mở chi tiết ca' })).toBeVisible();
	});

	test('NEEDS_RETAKE hiện hướng dẫn + chụp lại ngay trong hội thoại', async ({
		page,
		request,
		authSession,
	}) => {
		await page.goto('/ai');
		await openPhotoSheet(page);
		await chooseGalleryPhoto(page, 'too-small.png', tinyPhoto);
		const firstCreate = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();
		const firstResponse = await firstCreate;
		const firstCase = (await firstResponse.json()) as DiagnosisCaseJson;
		expect(firstCase.status).toBe('NEEDS_RETAKE');
		expect(firstCase.originConversationId).toBeTruthy();

		await expect(page.getByRole('heading', { name: 'Cần chụp lại ảnh' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(
			page.getByText('Ảnh quá nhỏ hoặc mờ. Hãy chụp lại gần cây, đủ sáng và giữ máy ổn định.'),
		).toBeVisible();
		await expect(page.getByText('Ảnh quá nhỏ hoặc mờ').first()).toBeVisible();

		await page.getByRole('button', { name: 'Chụp lại ảnh' }).click();
		await expect(
			page.getByRole('dialog').getByRole('heading', { name: 'Chẩn đoán ảnh' }),
		).toBeVisible();
		await chooseGalleryPhoto(page, 'leaf-retake.png', largePhoto);
		const retakeCreate = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();
		const retakeResponse = await retakeCreate;
		const retakeCase = (await retakeResponse.json()) as DiagnosisCaseJson;
		expect(retakeCase.originConversationId).toBe(firstCase.originConversationId);

		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();

		const cases = await apiList<DiagnosisCaseJson[]>(
			request,
			authSession.accessToken,
			'/diagnosis/cases',
		);
		expect(cases).toHaveLength(2);
		expect(cases.map((item) => item.status).sort()).toEqual(['COMPLETED', 'NEEDS_RETAKE']);
	});

	test('provider lỗi fail-closed không bịa kết quả và Thử lại tạo ca mới thành công', async ({
		page,
		request,
		authSession,
	}) => {
		const failMarker = `FAIL_ONCE_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
		const failingPhoto = Buffer.concat([largePhoto, Buffer.from(failMarker)]);
		await page.goto('/ai');
		await openPhotoSheet(page);
		await chooseGalleryPhoto(page, 'provider-fail.png', failingPhoto);

		const firstCreate = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();
		const firstResponse = await firstCreate;
		const firstCase = (await firstResponse.json()) as DiagnosisCaseJson;

		await expect(page.getByText('Chưa phân tích được ảnh')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText(/Dịch vụ AI/)).toBeVisible();
		await expect(page.getByText('Sâu tơ')).toHaveCount(0);

		const failed = await apiList<DiagnosisCaseJson[]>(
			request,
			authSession.accessToken,
			'/diagnosis/cases',
		);
		expect(failed[0]).toMatchObject({
			caseId: firstCase.caseId,
			status: 'FAILED',
			candidates: [],
			errorCode: 'AI_PROVIDER_FAILED',
		});

		const retryCreate = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Thử lại' }).click();
		const retryResponse = await retryCreate;
		expect(retryResponse.status()).toBe(201);
		const retryCase = (await retryResponse.json()) as DiagnosisCaseJson;
		expect(retryCase.caseId).not.toBe(firstCase.caseId);
		expect(retryCase.mediaIds).toEqual(firstCase.mediaIds);

		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();

		const cases = await apiList<DiagnosisCaseJson[]>(
			request,
			authSession.accessToken,
			'/diagnosis/cases',
		);
		expect(cases).toHaveLength(2);
		expect(cases.find((item) => item.caseId === retryCase.caseId)?.status).toBe('COMPLETED');
	});

	test('offline queue ảnh + idempotency rồi online tạo đúng 1 case, reload/lịch sử vẫn thấy kết quả', async ({
		page,
		context,
		request,
		authSession,
	}) => {
		const createRequests: Array<Record<string, unknown>> = [];
		await page.route('**/api/v1/diagnosis/cases', async (route) => {
			if (route.request().method() === 'POST') {
				const body = route.request().postDataJSON() as Record<string, unknown> | null;
				if (body) createRequests.push(body);
			}
			await route.continue();
		});
		await page.goto('/ai');
		const started = await sendChat(page, 'Sâu tơ trên cải ngọt xử lý thế nào?');
		const conversationId = String(started.body.conversationId);
		expect(conversationId).toBeTruthy();

		await context.setOffline(true);
		await openPhotoSheet(page);
		await chooseGalleryPhoto(page, 'leaf-offline.png', largePhoto);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();

		await expect(page.getByText('Chưa gửi ảnh — đang chờ mạng')).toBeVisible();
		await expect.poll(async () => (await readOutbox(page)).length, { timeout: 10_000 }).toBe(1);
		expect(createRequests).toHaveLength(0);
		const queuedItems = await readOutbox(page);
		expect(queuedItems).toHaveLength(1);
		const queuedKey = String(queuedItems[0]?.idempotencyKey ?? '');
		expect(queuedKey).toMatch(/^key-photo-/);
		const stored = await apiList<DiagnosisCaseJson[]>(
			request,
			authSession.accessToken,
			'/diagnosis/cases',
		);
		expect(stored).toHaveLength(0);

		await context.setOffline(false);
		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('Tin cậy 86%')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		expect(createRequests).toHaveLength(1);
		expect(createRequests[0]).toMatchObject({
			originConversationId: conversationId,
			idempotencyKey: queuedKey,
		});
		await expect.poll(async () => (await readOutbox(page)).length, { timeout: 10_000 }).toBe(0);

		const cases = await apiList<DiagnosisCaseJson[]>(
			request,
			authSession.accessToken,
			'/diagnosis/cases',
		);
		expect(cases).toHaveLength(1);
		expect(cases[0]).toMatchObject({
			status: 'COMPLETED',
			originConversationId: conversationId,
		});

		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Trợ lý NomoGreen' })).toBeVisible();
		await openHistoryConversation(page);
		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
	});
});
