import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { test } from '../fixtures';
import { API_BASE_URL, isApiResponse, openAssistantPhotoSheet } from '../helpers';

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

test.describe('Chẩn đoán ảnh giao diện cũ (mobile 430×900)', () => {
	test('Home → /capture → /voice: upload/create/poll thật, lưu ứng viên, lịch sử và kết quả chẩn đoán', async ({
		page,
		request,
		authSession,
	}) => {
		const token = authSession.accessToken;
		const { unitId } = await seedHouseholdUnit(request, token);

		await page.goto('/home');
		await page.getByRole('button', { name: 'Chụp ảnh' }).click();
		await expect(page).toHaveURL(/\/capture\?field=crop$/);
		await expect(page.getByRole('heading', { name: 'Quét sâu bệnh' })).toBeVisible();
		await expect(page.locator('video')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByRole('tab', { name: 'Trồng trọt' })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.getByRole('button', { name: 'Chụp ảnh' }).click();
		await expect(page).toHaveURL(/\/voice\?capture=1&field=crop$/);
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toBeVisible();
		await expect(dialog.locator('img')).toBeVisible();

		await dialog.getByRole('button', { name: /Gắn đơn vị sản xuất/ }).click();
		await page.getByRole('option', { name: /Cải ngọt/ }).click();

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
		const uploaded = (await uploadResponse.json()) as {
			mediaId: string;
			purpose: string;
		};
		expect(uploaded.purpose).toBe('DIAGNOSIS_PHOTO');

		const createResponse = await createResponsePromise;
		expect(createResponse.status()).toBe(201);
		const created = (await createResponse.json()) as DiagnosisCaseJson;
		expect(created.unitId).toBe(unitId);
		expect(created.mediaIds).toEqual([uploaded.mediaId]);
		expect(createRequests).toHaveLength(1);
		expect(createRequests[0]).toMatchObject({
			mediaIds: [uploaded.mediaId],
			unitId,
		});

		await expect(page.getByText('Kết quả chẩn đoán', { exact: true })).toBeVisible({
			timeout: 20_000,
		});
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		await expect(page.getByText('Tin cậy 86%').first()).toBeVisible();
		await expect(
			page.getByText('Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.'),
		).toBeVisible();

		const storedCase = await apiRequest<DiagnosisCaseJson>(
			request,
			token,
			'GET',
			`/diagnosis/cases/${created.caseId}`,
		);
		expect(storedCase.status).toBe(200);
		expect(storedCase.body.status).toBe('COMPLETED');
		const candidateId = storedCase.body.candidates[0]?.candidateId;
		expect(candidateId).toBeTruthy();

		await expect
			.poll(
				async () => {
					const response = await request.get(`${API_BASE_URL}/farm-records/profile`, {
						headers: { authorization: `Bearer ${token}` },
					});
					if (!response.ok()) return false;
					const body = (await response.json()) as {
						health: { cases: Array<{ caseId: string; unitId: string | null }> };
					};
					return body.health.cases.some(
						(item) => item.caseId === created.caseId && item.unitId === unitId,
					);
				},
				{ timeout: 15_000 },
			)
			.toBe(true);

		const resultPath = `/capture?case=${encodeURIComponent(created.caseId)}`;
		await page.goto(resultPath);
		await expect(page.getByRole('heading', { level: 1, name: 'Sâu tơ' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Sâu tơ').first()).toBeVisible();
		await expect(page.getByText('Tin cậy 86%').first()).toBeVisible();
		await page.reload();
		await expect(page.getByRole('heading', { level: 1, name: 'Sâu tơ' })).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByText('Tin cậy 86%').first()).toBeVisible();

		const selectPromise = page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname ===
					`/api/v1/diagnosis/cases/${created.caseId}/selected-candidate` &&
				response.request().method() === 'PATCH',
		);
		await page.getByRole('button', { name: 'Lưu vào hồ sơ' }).click();
		expect((await selectPromise).status()).toBe(200);
		await expect(page.getByText('Đã lưu kết quả vào Hồ sơ vườn')).toBeVisible();

		const profile = await apiRequest<{
			health: {
				cases: Array<{ caseId: string; selectedCandidateId: string | null }>;
			};
		}>(request, token, 'GET', '/farm-records/profile');
		expect(profile.status).toBe(200);
		expect(profile.body.health.cases.find((item) => item.caseId === created.caseId)).toMatchObject({
			selectedCandidateId: candidateId,
		});

		await page.goto('/history');
		await expect(page.getByRole('heading', { name: 'Lịch sử quét' })).toBeVisible();
		const historyButton = page.getByRole('button', { name: /Sâu tơ/ }).first();
		await expect(historyButton).toBeVisible({ timeout: 15_000 });
		await expect(page.getByText('Đã có kết quả').first()).toBeVisible();
		await historyButton.click();
		await expect(page).toHaveURL(new RegExp(`[?&]case=${created.caseId}`));
		await expect(page.getByRole('heading', { level: 1, name: 'Sâu tơ' })).toBeVisible({
			timeout: 15_000,
		});

		await page.getByRole('button', { name: 'Xem Hồ sơ sản xuất' }).click();
		await expect(page).toHaveURL(new RegExp(`/farm\\?unitId=${unitId}`));
		await expect(page.getByRole('heading', { level: 1, name: 'Sức khỏe cây, con' })).toBeVisible();
	});

	test('nút Tải ảnh lên trên /capture mở thư viện và đưa ảnh đã chọn sang /voice', async ({
		page,
	}) => {
		await page.goto('/capture?field=livestock');
		await expect(page.locator('video')).toBeVisible({ timeout: 15_000 });

		const chooserPromise = page.waitForEvent('filechooser');
		await page.getByRole('button', { name: 'Tải ảnh từ thư viện máy lên' }).first().click();
		const chooser = await chooserPromise;
		await chooser.setFiles({
			name: 'chon-tu-thu-vien.png',
			mimeType: 'image/png',
			buffer: buildPng(32, 32, true),
		});

		await expect(page).toHaveURL(/\/voice\?capture=1&field=livestock$/);
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('heading', { name: 'Chẩn đoán ảnh vật nuôi' })).toBeVisible();
		await expect(dialog.locator('img')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Dùng ảnh này' })).toBeVisible();
	});
	test('ảnh quá nhỏ trả NEEDS_RETAKE và nút chụp lại mở lại sheet cũ', async ({ page }) => {
		expect(tinyPhoto.length).toBeLessThan(10_000);
		await page.goto('/voice?stage=answer');
		await openAssistantPhotoSheet(page);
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
		await page.getByRole('button', { name: 'Chụp lại ảnh' }).click();
		await expect(
			page.getByRole('dialog').getByRole('heading', { name: 'Chẩn đoán ảnh' }),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Dùng ảnh này' })).toHaveCount(0);
	});

	test('/diagnosis đã bị gỡ; /capture giữ màn quét ảnh cũ', async ({ page }) => {
		await page.goto('/diagnosis');
		await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible();
		await page.goto('/capture');
		await expect(page.getByRole('heading', { name: 'Quét sâu bệnh' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toHaveCount(0);
	});
});
