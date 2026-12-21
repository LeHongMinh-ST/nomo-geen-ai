import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { test } from '../fixtures';
import { API_BASE_URL, isApiResponse } from '../helpers';

test.use({ viewport: { width: 430, height: 900 } });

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
	selectedCandidateId: string | null;
	mediaIds: string[];
	candidates: Array<{ candidateId: string; label: string; confidence: number }>;
	disclaimer: string;
	errorCode: string | null;
}

async function apiRequest<T>(
	request: APIRequestContext,
	token: string,
	method: 'GET' | 'POST' | 'PATCH',
	path: string,
	data?: unknown,
): Promise<{ status: number; body: T }> {
	const response = await request.fetch(`${API_BASE_URL}${path}`, {
		method,
		headers: {
			authorization: `Bearer ${token}`,
			...(data !== undefined ? { 'content-type': 'application/json' } : {}),
		},
		...(data !== undefined ? { data } : {}),
	});
	const text = await response.text();
	let body: unknown = null;
	if (text) {
		try {
			body = JSON.parse(text);
		} catch {
			body = text;
		}
	}
	return { status: response.status(), body: body as T };
}

async function seedHouseholdUnit(
	request: APIRequestContext,
	token: string,
): Promise<{ unitId: string }> {
	const farm = await apiRequest<{ id: string }>(request, token, 'POST', '/farm-records/farms', {
		displayName: 'Vườn E2E Chẩn đoán',
		provinceCode: '01',
		communeCode: '00004',
	});
	expect(farm.status).toBe(201);
	const patched = await apiRequest<{ profileVersion: number }>(
		request,
		token,
		'PATCH',
		'/farm-records/profile',
		{
			profileVersion: 1,
			areaM2: 120,
			purpose: 'Trồng rau E2E',
			soilType: 'Đất thịt',
			waterSource: 'Nước mưa',
		},
	);
	expect(patched.status).toBe(200);

	const session = await apiRequest<{ sessionId: string }>(
		request,
		token,
		'POST',
		'/capture/sessions',
		{ screen: 'voice' },
	);
	expect(session.status).toBe(201);
	const turn = await apiRequest<{
		options?: Array<{ value: string; label: string }>;
	}>(request, token, 'POST', `/capture/sessions/${session.body.sessionId}/turns`, {
		clientTurnId: `diag-canonical-turn-${randomUUID()}`,
		modality: 'TEXT',
		text: 'Hôm nay trồng 1 luống rau cải',
	});
	expect(turn.status).toBe(201);
	const cabbage = turn.body.options?.find((option) => option.label === 'Cải ngọt');
	if (!cabbage) throw new Error('Missing Cải ngọt option from capture turn');
	const chip = await apiRequest<{ state: string; draftVersion: number }>(
		request,
		token,
		'POST',
		`/capture/sessions/${session.body.sessionId}/turns`,
		{
			clientTurnId: `diag-canonical-chip-${randomUUID()}`,
			modality: 'CHIP',
			chip: { slot: 'species', value: cabbage.value, label: cabbage.label },
		},
	);
	expect(chip.status).toBe(201);
	const confirm = await apiRequest<{ commitId: string }>(
		request,
		token,
		'POST',
		`/capture/sessions/${session.body.sessionId}/confirm`,
		{
			draftVersion: chip.body.draftVersion,
			idempotencyKey: `diag-canonical-confirm-${randomUUID()}`,
		},
	);
	expect(confirm.status).toBe(201);

	const units = await apiRequest<Array<{ id: string; speciesLabel: string }>>(
		request,
		token,
		'GET',
		'/farm-records/units',
	);
	expect(units.status).toBe(200);
	const unit = units.body.find((item) => item.speciesLabel === 'Cải ngọt');
	if (!unit) throw new Error('Seeded unit not found');
	return { unitId: unit.id };
}

async function chooseGalleryPhoto(page: Page, name: string, buffer: Buffer): Promise<void> {
	const chooserPromise = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Chọn ảnh từ thư viện' }).click();
	const chooser = await chooserPromise;
	await chooser.setFiles({ name, mimeType: 'image/png', buffer });
	await expect(page.getByRole('button', { name: 'Dùng ảnh này' })).toBeVisible();
}

test.describe('Chẩn đoán ảnh canonical /diagnosis (mobile 430×900)', () => {
	test('Home → /diagnosis: upload/create/poll thật, unit/species/idempotency, candidate/feedback, lịch sử và health /farm', async ({
		page,
		request,
		authSession,
	}) => {
		expect(largePhoto.length).toBeGreaterThan(10_000);
		const token = authSession.accessToken;
		const { unitId } = await seedHouseholdUnit(request, token);

		await page.goto('/home');
		await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
		await expect(page).toHaveURL(/\/diagnosis\?field=crop$/);
		await expect(page.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeVisible();
		const unitSelect = page.getByRole('button', { name: /Đơn vị sản xuất/ });
		await expect(unitSelect).toContainText('Cải ngọt');

		await chooseGalleryPhoto(page, 'leaf-canonical.png', largePhoto);

		const createRequests: Array<Record<string, unknown>> = [];
		await page.route('**/api/v1/diagnosis/cases', async (route) => {
			if (route.request().method() === 'POST') {
				const body = route.request().postDataJSON() as Record<string, unknown> | null;
				if (body) createRequests.push(body);
			}
			await route.continue();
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
		const uploaded = (await uploadResponse.json()) as { mediaId: string; purpose: string };
		expect(uploaded.purpose).toBe('DIAGNOSIS_PHOTO');

		const createResponse = await createResponsePromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.unitId).toBe(unitId);
		expect(created.originConversationId).toBeNull();
		expect(createRequests).toHaveLength(1);
		expect(createRequests[0]).toMatchObject({
			mediaIds: [uploaded.mediaId],
			unitId,
			speciesId: 'CROP_CABBAGE_SWEET',
		});
		expect(String(createRequests[0]?.idempotencyKey)).toMatch(/^key-photo-/);
		expect(createRequests[0]?.originConversationId).toBeUndefined();

		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();
		await expect(page.getByText(/Nguồn: hồ sơ /).first()).toBeVisible();
		await expect(
			page.getByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`[?&]case=${created.caseId}`));

		await page.reload();
		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 20_000 });
		await expect(page.getByText('Tin cậy 86%')).toBeVisible();

		const storedCase = await apiRequest<DiagnosisCaseJson>(
			request,
			token,
			'GET',
			`/diagnosis/cases/${created.caseId}`,
		);
		expect(storedCase.status).toBe(200);
		expect(storedCase.body.status).toBe('COMPLETED');
		expect(storedCase.body.unitId).toBe(unitId);
		const candidateId = storedCase.body.candidates[0]?.candidateId;
		expect(candidateId).toBeTruthy();

		const selectPromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname ===
					`/api/v1/diagnosis/cases/${created.caseId}/selected-candidate` &&
				response.request().method() === 'PATCH',
		);
		await page.getByRole('button', { name: 'Chọn kết quả này' }).first().click();
		const selectResponse = await selectPromise;
		expect(selectResponse.status()).toBe(200);
		expect((await selectResponse.json()) as DiagnosisCaseJson).toMatchObject({
			selectedCandidateId: candidateId,
		});
		await expect(page.getByRole('button', { name: 'Đang chọn kết quả này' })).toBeDisabled();

		const feedbackPromise = page.waitForResponse((response) =>
			isApiResponse(response, `/diagnosis/cases/${created.caseId}/feedback`, 'POST'),
		);
		await page.getByRole('button', { name: 'Hữu ích', exact: true }).click();
		await page.getByLabel('Tên bệnh/sâu thực tế (nếu biết)').fill('Sâu tơ');
		await page.getByLabel('Ghi chú thêm').fill('Lá thủng nhiều, đúng kết quả');
		await page.getByRole('button', { name: 'Gửi phản hồi' }).click();
		expect((await feedbackPromise).status()).toBe(201);
		await expect(page.getByText('Đã gửi phản hồi')).toBeVisible();

		const profile = await apiRequest<{
			health: {
				summary: { totalCases: number; latestCaseId: string | null };
				cases: Array<{
					caseId: string;
					unitId: string | null;
					selectedCandidateId: string | null;
					feedback: { rating: string } | null;
				}>;
			};
		}>(request, token, 'GET', '/farm-records/profile');
		expect(profile.status).toBe(200);
		const healthCase = profile.body.health.cases.find((item) => item.caseId === created.caseId);
		expect(healthCase).toMatchObject({
			caseId: created.caseId,
			unitId,
			selectedCandidateId: candidateId,
			feedback: { rating: 'HELPFUL' },
		});

		await page.goto('/diagnosis?view=history');
		const historyButton = page.getByRole('button', { name: /Sâu tơ/ }).first();
		await expect(historyButton).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Đã có kết quả').first()).toBeVisible();
		await historyButton.click();
		await expect(page).toHaveURL(new RegExp(`[?&]case=${created.caseId}`));
		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });

		await page.goBack();
		await expect(page).toHaveURL(/\/diagnosis\?view=history$/);
		await expect(page.getByRole('button', { name: /Sâu tơ/ }).first()).toBeVisible({
			timeout: 15_000,
		});
		await page.goForward();
		await expect(page).toHaveURL(new RegExp(`[?&]case=${created.caseId}`));
		await expect(page.getByText('Kết quả chẩn đoán')).toBeVisible({ timeout: 15_000 });

		const farmLink = page.getByRole('link', { name: 'Xem trong Hồ sơ sản xuất' });
		await expect(farmLink).toBeVisible();
		await farmLink.click();
		await expect(page).toHaveURL(new RegExp(`/farm\\?unitId=${unitId}`));
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Sức khỏe', exact: true })).toBeVisible();
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
	});

	test('ảnh quá nhỏ trả NEEDS_RETAKE trên /diagnosis và nút chụp lại trở về camera', async ({
		page,
	}) => {
		expect(tinyPhoto.length).toBeLessThan(10_000);
		await page.goto('/diagnosis');
		await expect(page.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toBeVisible();
		await chooseGalleryPhoto(page, 'too-small-canonical.png', tinyPhoto);
		const createPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/diagnosis/cases', 'POST'),
		);
		await page.getByRole('button', { name: 'Dùng ảnh này' }).click();
		const createResponse = await createPromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.status).toBe('NEEDS_RETAKE');

		await expect(page.getByRole('heading', { name: 'Cần chụp lại ảnh' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(
			page.getByText('Ảnh quá nhỏ hoặc mờ. Hãy chụp lại gần cây, đủ sáng và giữ máy ổn định.'),
		).toBeVisible();
		await expect(page.getByText('Ảnh quá nhỏ hoặc mờ').first()).toBeVisible();
		await expect(
			page.getByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeVisible();
		await page.getByRole('button', { name: 'Chụp lại ảnh' }).click();
		await expect(page.getByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Dùng ảnh này' })).toHaveCount(0);
	});
});
