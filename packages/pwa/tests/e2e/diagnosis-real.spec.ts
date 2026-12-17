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

interface MediaAssetJson {
	mediaId: string;
	purpose: string;
	status: string;
	mime: string;
}

interface DiagnosisCaseJson {
	caseId: string;
	status: string;
	mediaIds: string[];
	quality: { flags?: string[]; retakeGuidance?: string } | null;
	candidates: Array<{ label: string; confidence: number; profileId: string | null }>;
	disclaimer: string;
	errorCode: string | null;
}

interface NotificationItemJson {
	notificationId: string;
	category: string;
	title: string;
	body: string;
	payloadRefs?: { caseId?: string };
}

async function chooseGalleryImage(
	page: Page,
	name: string,
	buffer: Buffer,
	type = 'image/png',
): Promise<void> {
	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Chọn ảnh từ thư viện' }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({ name, mimeType: type, buffer });
	await expect(page.getByRole('button', { name: 'Dùng ảnh này' })).toBeVisible();
}

async function getCaseWithToken(
	request: APIRequestContext,
	caseId: string,
	accessToken: string,
): Promise<DiagnosisCaseJson> {
	const response = await request.get(`${API_BASE_URL}/diagnosis/cases/${caseId}`, {
		headers: { authorization: `Bearer ${accessToken}` },
	});
	expect(response.status()).toBe(200);
	return (await response.json()) as DiagnosisCaseJson;
}

test.describe('Chẩn đoán ảnh thật qua media-assets + diagnosis', () => {
	test('upload ảnh thật → tạo case → poll kết quả backend → notification DIAGNOSIS_RESULT mở đúng case → feedback', async ({
		page,
		request,
		authSession,
	}) => {
		expect(largePhoto.length).toBeGreaterThan(10_000);
		await page.goto('/diagnosis');
		await expect(page.getByRole('heading', { level: 1, name: 'Chẩn đoán ảnh' })).toBeVisible();

		await chooseGalleryImage(page, 'leaf-healthy.png', largePhoto);
		await expect(page.getByText('Xem lại ảnh')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Dùng ảnh này' })).toBeVisible();

		const uploadResponsePromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === '/api/v1/media-assets' &&
				response.request().method() === 'POST',
		);
		const createResponsePromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === '/api/v1/diagnosis/cases' &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();

		const uploadResponse = await uploadResponsePromise;
		expect(uploadResponse.status()).toBe(201);
		const uploaded = (await uploadResponse.json()) as MediaAssetJson;
		expect(uploaded).toMatchObject({
			purpose: 'DIAGNOSIS_PHOTO',
			status: 'READY',
			mime: 'image/png',
		});

		const createResponse = await createResponsePromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.caseId).toBeTruthy();
		expect(created.mediaIds).toEqual([uploaded.mediaId]);

		await expect(page.getByRole('heading', { name: 'Nguồn kết quả' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText(/Nguồn: hồ sơ /).first()).toBeVisible();
		await expect(
			page.getByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeVisible();

		await expect
			.poll(
				async () => {
					const response = await request.get(`${API_BASE_URL}/diagnosis/cases/${created.caseId}`, {
						headers: { authorization: `Bearer ${authSession.accessToken}` },
					});
					if (!response.ok()) return null;
					return ((await response.json()) as DiagnosisCaseJson).status;
				},
				{ timeout: 15_000 },
			)
			.toBe('COMPLETED');
		const dbCase = await getCaseWithToken(request, created.caseId, authSession.accessToken);
		expect(dbCase.candidates[0]).toMatchObject({ label: 'Sâu tơ' });
		expect(dbCase.disclaimer).toContain('Kết quả từ AI mang tính tham khảo');

		await page.getByRole('tab', { name: 'Lịch sử' }).click();
		const historyItem = page.getByRole('button', { name: /Sâu tơ/ });
		await expect(historyItem).toBeVisible();
		await expect(historyItem.getByText('Đã có kết quả')).toBeVisible();

		await expect
			.poll(
				async () => {
					const response = await request.get(`${API_BASE_URL}/notifications`, {
						headers: { authorization: `Bearer ${authSession.accessToken}` },
					});
					if (!response.ok()) return false;
					const body = (await response.json()) as { items: NotificationItemJson[] };
					return body.items.some(
						(item) =>
							item.category === 'DIAGNOSIS_RESULT' && item.payloadRefs?.caseId === created.caseId,
					);
				},
				{ timeout: 15_000 },
			)
			.toBe(true);

		const homeResponse = await page.goto('/home');
		expect(homeResponse?.status()).toBe(200);
		const notificationsButton = page.getByRole('button', { name: /Thông báo, \d+ tin mới/ });
		await expect(notificationsButton).toBeVisible();
		await notificationsButton.click();
		await expect(page).toHaveURL(/\/notifications$/);
		const diagnosisNotification = page.getByRole('button', {
			name: /Có kết quả chẩn đoán/,
		});
		await expect(diagnosisNotification).toBeVisible();
		await expect(diagnosisNotification).toContainText('Ứng viên hàng đầu: Sâu tơ');
		await diagnosisNotification.click();

		await expect(page).toHaveURL(new RegExp(`/diagnosis\\?case=${created.caseId}$`));
		await expect(page.getByRole('heading', { name: 'Nguồn kết quả' })).toBeVisible();
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();

		await page.getByRole('button', { name: 'Hữu ích', exact: true }).click();
		await page.getByLabel('Tên bệnh/sâu thực tế (nếu biết)').fill('Sâu tơ');
		await page.getByLabel('Ghi chú thêm').fill('Lá bị ăn thủng nhiều');
		const feedbackResponsePromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === `/api/v1/diagnosis/cases/${created.caseId}/feedback` &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Gửi phản hồi' }).click();
		const feedbackResponse = await feedbackResponsePromise;
		expect(feedbackResponse.status()).toBe(201);
		expect(await feedbackResponse.json()).toMatchObject({
			caseId: created.caseId,
			rating: 'HELPFUL',
			actualResult: 'Sâu tơ',
			note: 'Lá bị ăn thủng nhiều',
		});
		await expect(page.getByText('Đã gửi phản hồi')).toBeVisible();
	});

	test('ảnh kém chất lượng trả NEEDS_RETAKE và UI hướng dẫn chụp lại', async ({
		page,
		request,
		authSession,
	}) => {
		expect(tinyPhoto.length).toBeLessThan(10_000);
		await page.goto('/diagnosis');
		await chooseGalleryImage(page, 'too-small.png', tinyPhoto);

		const createResponsePromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === '/api/v1/diagnosis/cases' &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();
		const createResponse = await createResponsePromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.status).toBe('NEEDS_RETAKE');
		expect(created.quality?.flags).toContain('TOO_SMALL');

		await expect(page.getByRole('heading', { name: 'Cần chụp lại ảnh' })).toBeVisible();
		await expect(
			page.getByText('Ảnh quá nhỏ hoặc mờ. Hãy chụp lại gần cây, đủ sáng và giữ máy ổn định.'),
		).toBeVisible();
		await expect(page.getByText('Ảnh quá nhỏ hoặc mờ').first()).toBeVisible();

		const dbCase = await getCaseWithToken(request, created.caseId, authSession.accessToken);
		expect(dbCase.status).toBe('NEEDS_RETAKE');
		expect(dbCase.quality?.retakeGuidance).toContain('Ảnh quá nhỏ hoặc mờ');

		await page.getByRole('button', { name: 'Chụp lại ảnh' }).click();
		await expect(page.getByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeVisible();
	});

	test('camera thật chụp frame và upload qua media-assets', async ({ page }) => {
		await page.goto('/diagnosis');
		const captureButton = page.getByRole('button', { name: 'Chụp ảnh', exact: true });
		await expect(captureButton).toBeVisible();
		await expect(captureButton).toBeEnabled({ timeout: 10_000 });
		await captureButton.click();

		await expect(page.getByRole('button', { name: 'Dùng ảnh này' })).toBeVisible({
			timeout: 10_000,
		});
		const uploadResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/media-assets', 'POST'),
		);
		const createResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();
		const uploadResponse = await uploadResponsePromise;
		expect(uploadResponse.status()).toBe(201);
		const uploaded = (await uploadResponse.json()) as MediaAssetJson;
		expect(uploaded).toMatchObject({
			purpose: 'DIAGNOSIS_PHOTO',
			status: 'READY',
			mime: 'image/jpeg',
		});
		const createResponse = await createResponsePromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.mediaIds).toEqual([uploaded.mediaId]);
	});
});
