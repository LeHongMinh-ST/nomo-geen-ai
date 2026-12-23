import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../fixtures';
import { API_BASE_URL, isApiResponse, registerAccount, uniqueEmail } from '../helpers';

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

function apiGet<T>(request: APIRequestContext, token: string, path: string) {
	return apiRequest<T>(request, token, 'GET', path);
}

function apiPost<T>(request: APIRequestContext, token: string, path: string, data: unknown) {
	return apiRequest<T>(request, token, 'POST', path, data);
}

function apiPatch<T>(request: APIRequestContext, token: string, path: string, data: unknown) {
	return apiRequest<T>(request, token, 'PATCH', path, data);
}

async function seedHouseholdProfile(
	request: APIRequestContext,
	token: string,
	displayName: string,
): Promise<string> {
	const farm = await apiPost<{ id: string }>(request, token, '/farm-records/farms', {
		displayName,
		provinceCode: '01',
		communeCode: '00004',
	});
	expect(farm.status).toBe(201);
	const patched = await apiPatch<{ profileVersion: number; areaM2: number }>(
		request,
		token,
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
	expect(patched.body).toMatchObject({ profileVersion: 2, areaM2: 120 });
	return farm.body.id;
}

async function seedPlanting(
	request: APIRequestContext,
	token: string,
): Promise<{ siteId: string; unitId: string }> {
	const session = await apiPost<{ sessionId: string }>(request, token, '/capture/sessions', {
		screen: 'voice',
	});
	expect(session.status).toBe(201);
	const turn = await apiPost<{
		state: string;
		options?: Array<{ value: string; label: string }>;
	}>(request, token, `/capture/sessions/${session.body.sessionId}/turns`, {
		clientTurnId: `farm-profile-turn-${randomUUID()}`,
		modality: 'TEXT',
		text: 'Hôm nay trồng 1 luống rau cải 10 m2',
	});
	expect(turn.status).toBe(201);
	const cabbage = turn.body.options?.find((option) => option.label === 'Cải ngọt');
	if (!cabbage) throw new Error('Missing Cải ngọt option from capture turn');
	const chip = await apiPost<{ state: string; draftVersion: number }>(
		request,
		token,
		`/capture/sessions/${session.body.sessionId}/turns`,
		{
			clientTurnId: `farm-profile-chip-${randomUUID()}`,
			modality: 'CHIP',
			chip: { slot: 'species', value: cabbage.value, label: cabbage.label },
		},
	);
	expect(chip.status).toBe(201);
	expect(chip.body.state).toBe('CONFIRMING');
	const confirm = await apiPost<{ commitId: string }>(
		request,
		token,
		`/capture/sessions/${session.body.sessionId}/confirm`,
		{
			draftVersion: chip.body.draftVersion,
			idempotencyKey: `farm-profile-confirm-${randomUUID()}`,
		},
	);
	expect(confirm.status).toBe(201);

	const units = await apiGet<Array<{ id: string; speciesLabel: string }>>(
		request,
		token,
		'/farm-records/units',
	);
	expect(units.status).toBe(200);
	const unit = units.body.find((item) => item.speciesLabel === 'Cải ngọt');
	if (!unit) throw new Error('Seeded unit not found');
	const sites = await apiGet<Array<{ id: string; name: string }>>(
		request,
		token,
		'/farm-records/sites',
	);
	expect(sites.status).toBe(200);
	const site = sites.body.find((item) => item.name.includes('Cải ngọt'));
	if (!site) throw new Error('Seeded site not found');
	return { siteId: site.id, unitId: unit.id };
}

async function seedCarePlan(request: APIRequestContext, token: string, unitId: string) {
	const session = await apiPost<{ sessionId: string }>(request, token, '/capture/sessions', {
		unitId,
		screen: 'home',
	});
	expect(session.status).toBe(201);
	const turn = await apiPost<{
		state: string;
		draftVersion: number;
		drafts?: Array<{ entityType: string }>;
	}>(request, token, `/capture/sessions/${session.body.sessionId}/turns`, {
		clientTurnId: `farm-profile-plan-${randomUUID()}`,
		modality: 'TEXT',
		text: 'Lập kế hoạch chăm sóc cho cải ngọt',
	});
	expect(turn.status).toBe(201);
	expect(turn.body.state).toBe('CONFIRMING');
	expect(turn.body.drafts?.[0]?.entityType).toBe('CARE_PLAN');
	const confirm = await apiPost<{ commitId: string }>(
		request,
		token,
		`/capture/sessions/${session.body.sessionId}/confirm`,
		{
			draftVersion: turn.body.draftVersion,
			idempotencyKey: `farm-profile-plan-confirm-${randomUUID()}`,
		},
	);
	expect(confirm.status).toBe(201);
}

test.describe('Hồ sơ sản xuất /farm với backend thật', () => {
	test('trang chính gọn, mở từng màn con, sửa hồ sơ + đơn vị qua PATCH và reload giữ dữ liệu mới', async ({
		page,
		authSession,
	}) => {
		const token = authSession.accessToken;
		await seedHouseholdProfile(page.request, token, 'Vườn E2E Hồ sơ');
		const { unitId } = await seedPlanting(page.request, token);
		await seedCarePlan(page.request, token, unitId);

		const profileResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.goto('/farm');
		expect((await profileResponse).status()).toBe(200);

		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect(page.getByText('Vườn E2E Hồ sơ')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Luống Cải ngọt', exact: true })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: /^Cải ngọt/ })).toBeVisible();
		await expect(page.getByRole('list', { name: 'Giai đoạn phát triển' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Chưa quét Sức khỏe' })).toBeVisible();
		// Everything about the crop fits on one phone screen, above the bottom bar.
		const plan = page.getByRole('button', { name: /^Kế hoạch và lịch nhắc/ });
		const planBox = await plan.boundingBox();
		if (!planBox) throw new Error('Missing plan row');
		expect(planBox.y + planBox.height).toBeLessThanOrEqual(844 - 92);

		const openDetail = async (row: RegExp, title: string) => {
			await page.getByRole('button', { name: row }).click();
			await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
		};
		const back = page.getByRole('button', { name: 'Quay lại' });
		await openDetail(/^Nhật ký chăm sóc/, 'Nhật ký chăm sóc');
		await expect(page.getByText('Tuần này')).toBeVisible();
		await back.click();
		await openDetail(/^Kế hoạch và lịch nhắc/, 'Kế hoạch và lịch nhắc');
		await expect(page.getByText('Kế hoạch đang chạy')).toBeVisible();
		await expect(page.getByText(/^\d+ việc$/)).toBeVisible();
		await expect(page.getByText('Tưới nước lần đầu').first()).toBeVisible();
		await page.goBack();
		await openDetail(/Sức khỏe$/, 'Sức khỏe cây, con');
		await expect(page.getByText('Chưa có ca chẩn đoán nào').first()).toBeVisible();
		await back.click();
		await openDetail(/VietGAP$/, 'Sản lượng và đánh giá');
		await expect(
			page.getByRole('heading', { level: 2, name: 'Sản lượng thu hoạch' }),
		).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Đánh giá sản phẩm' })).toBeVisible();
		await back.click();
		await openDetail(/^Xem khu vườn$/, 'Khu vườn của bạn');
		await expect(page.getByText('120 m²')).toBeVisible();
		await expect(page.getByText('Trồng rau E2E')).toBeVisible();
		await expect(page.getByText('Bạn nhập').first()).toBeVisible();

		await page.getByRole('button', { name: 'Sửa hồ sơ vườn' }).click();
		await page.getByLabel('Diện tích (m²)').fill('180');
		await page.getByLabel('Mục đích').fill('Rau sạch E2E');
		const patchResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'PATCH'),
		);
		await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
		const patchResponse = await patchResponsePromise;
		expect(patchResponse.status()).toBe(200);
		expect(await patchResponse.json()).toMatchObject({
			profileVersion: 3,
			areaM2: 180,
			purpose: 'Rau sạch E2E',
		});
		await expect(page.getByText('180 m²')).toBeVisible();
		await expect(page.getByText('Đã lưu thay đổi.')).toBeVisible();

		const reloadResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.reload();
		expect((await reloadResponse).status()).toBe(200);
		await expect(page.getByText('180 m²')).toBeVisible();
		await expect(page.getByText('Rau sạch E2E')).toBeVisible();

		await page.getByRole('button', { name: 'Sửa đơn vị Cải ngọt' }).click();
		await page.getByLabel('Số lượng cây/con').fill('45');
		await page.getByLabel('Diện tích (m²)').fill('15');
		const unitPatchPromise = page.waitForResponse(
			(response) =>
				/\/api\/v1\/farm-records\/units\/[^/]+$/.test(new URL(response.url()).pathname) &&
				response.request().method() === 'PATCH',
		);
		await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
		const unitPatchResponse = await unitPatchPromise;
		expect(unitPatchResponse.status()).toBe(200);
		expect(await unitPatchResponse.json()).toMatchObject({
			areaM2: 15,
			plantCount: 45,
		});
		await expect(page.getByRole('button', { name: 'Luống Cải ngọt · 15 m²' })).toBeVisible();

		await page.reload();
		await expect(page.getByRole('button', { name: 'Luống Cải ngọt · 15 m²' })).toBeVisible();
		await expect(page.getByText('45 cây')).toBeVisible();
	});

	test('409 stale yêu cầu tải lại không ghi đè, hộ khác bị chặn 404', async ({
		page,
		authSession,
		request,
	}) => {
		const token = authSession.accessToken;
		await seedHouseholdProfile(page.request, token, 'Vườn E2E Stale');
		const { siteId, unitId } = await seedPlanting(page.request, token);

		const profileGet = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.goto('/farm?view=garden');
		expect((await profileGet).status()).toBe(200);
		await expect(page.getByText('Vườn E2E Stale')).toBeVisible();

		const external = await apiPatch<{ profileVersion: number }>(
			page.request,
			token,
			'/farm-records/profile',
			{ profileVersion: 2, purpose: 'Server đã đổi' },
		);
		expect(external.status).toBe(200);
		expect(external.body.profileVersion).toBe(3);

		await page.getByRole('button', { name: 'Sửa hồ sơ vườn' }).click();
		await page.getByLabel('Diện tích (m²)').fill('200');
		const stalePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'PATCH'),
		);
		await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
		const staleResponse = await stalePromise;
		expect(staleResponse.status()).toBe(409);
		expect((await staleResponse.json()).code).toBe('PROFILE_VERSION_CONFLICT');
		await expect(page.getByText('Dữ liệu đã thay đổi ở nơi khác')).toBeVisible();
		await expect(page.getByText(/Hồ sơ đã được cập nhật ở nơi khác/)).toBeVisible();

		const afterStale = await apiGet<{
			farm: { areaM2: number; purpose: string; profileVersion: number };
		}>(page.request, token, '/farm-records/profile');
		expect(afterStale.status).toBe(200);
		expect(afterStale.body.farm).toMatchObject({
			areaM2: 120,
			purpose: 'Server đã đổi',
			profileVersion: 3,
		});

		const reloadPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.getByRole('button', { name: 'Tải lại hồ sơ' }).click();
		expect((await reloadPromise).status()).toBe(200);
		await expect(page.getByText('Server đã đổi')).toBeVisible();
		await expect(page.getByText('Dữ liệu đã thay đổi ở nơi khác')).toHaveCount(0);

		const other = await registerAccount(request, {
			loginIdentifier: uniqueEmail('farm-other'),
		});
		const otherProfile = await apiPatch(request, other.accessToken, '/farm-records/profile', {
			profileVersion: 1,
			purpose: 'x',
		});
		expect(otherProfile.status).toBe(404);
		const otherSite = await apiPatch(request, other.accessToken, `/farm-records/sites/${siteId}`, {
			name: 'Chiếm khu vực',
		});
		expect(otherSite.status).toBe(404);
		const otherUnit = await apiPatch(request, other.accessToken, `/farm-records/units/${unitId}`, {
			areaM2: 5,
		});
		expect(otherUnit.status).toBe(404);
		const otherGet = await apiGet<{ farm: unknown; sites: unknown[] }>(
			request,
			other.accessToken,
			'/farm-records/profile',
		);
		expect(otherGet.status).toBe(200);
		expect(otherGet.body.farm).toBeNull();
		expect(otherGet.body.sites).toEqual([]);
	});
});
