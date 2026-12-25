import { randomUUID } from 'node:crypto';
import { type APIRequestContext, request as playwrightRequest } from '@playwright/test';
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

function apiPost<T>(request: APIRequestContext, token: string, path: string, data: unknown) {
	return apiRequest<T>(request, token, 'POST', path, data);
}

function apiGet<T>(request: APIRequestContext, token: string, path: string) {
	return apiRequest<T>(request, token, 'GET', path);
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
		clientTurnId: `vietgap-turn-${randomUUID()}`,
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
			clientTurnId: `vietgap-chip-${randomUUID()}`,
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
			idempotencyKey: `vietgap-confirm-${randomUUID()}`,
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

async function seedPastApplication(
	request: APIRequestContext,
	token: string,
	unitId: string,
): Promise<void> {
	const session = await apiPost<{ sessionId: string }>(request, token, '/capture/sessions', {
		unitId,
		screen: 'voice',
	});
	expect(session.status).toBe(201);
	const turn = await apiPost<{ state: string; draftVersion: number }>(
		request,
		token,
		`/capture/sessions/${session.body.sessionId}/turns`,
		{
			clientTurnId: `vietgap-app-turn-${randomUUID()}`,
			modality: 'TEXT',
			text: 'Phun AbaGreen 3.6EC ngày 2026-11-01',
		},
	);
	expect(turn.status).toBe(201);
	expect(turn.body.state).toBe('CONFIRMING');
	const confirm = await apiPost<{ commitId: string }>(
		request,
		token,
		`/capture/sessions/${session.body.sessionId}/confirm`,
		{
			draftVersion: turn.body.draftVersion,
			idempotencyKey: `vietgap-app-confirm-${randomUUID()}`,
		},
	);
	expect(confirm.status).toBe(201);
}

test.describe('Đánh giá VietGAP nội bộ trên /farm (G-10)', () => {
	test('thiếu dữ liệu không kết luận đạt, đủ dữ liệu ra checklist Đạt, không thấy dữ liệu hộ khác', async ({
		page,
		authSession,
	}) => {
		const token = authSession.accessToken;
		await seedHouseholdProfile(page.request, token, 'Vườn VietGAP E2E');
		const { unitId } = await seedPlanting(page.request, token);

		const profileResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/farm-records/profile', 'GET'),
		);
		await page.goto('/farm?view=product');
		expect((await profileResponsePromise).status()).toBe(200);

		await page.getByText('Chi tiết VietGAP & an toàn').click();
		const block = page.getByRole('region', { name: 'Đánh giá sản phẩm (VietGAP nội bộ)' });
		await expect(block).toBeVisible();
		await expect(block.getByRole('button', { name: /Đơn vị sản xuất: Cải ngọt/ })).toBeVisible();

		const firstResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/safety/checks', 'POST'),
		);
		await block.getByRole('button', { name: 'Đánh giá VietGAP nội bộ' }).click();
		const firstResponse = await firstResponsePromise;
		expect(firstResponse.status()).toBe(201);
		const missing = (await firstResponse.json()) as {
			checkType: string;
			verdict: string;
			dataCompleteness: number;
			criteriaKey: string;
			criteriaVersion: number;
			checklist: Array<{ key: string; status: string; evidenceRefs: unknown[] }>;
		};
		expect(missing.checkType).toBe('STANDARDS');
		expect(missing.criteriaKey).toBe('VIETGAP_INTERNAL');
		expect(missing.criteriaVersion).toBe(1);
		expect(missing.verdict).not.toBe('A');
		expect(missing.dataCompleteness).toBeLessThan(100);
		expect(missing.checklist.find((item) => item.key === 'PRODUCTION_SITE')?.status).toBe('Đạt');
		expect(
			missing.checklist.every((item) => item.status !== 'Thiếu' || item.evidenceRefs.length > 0),
		).toBe(true);

		await expect(block.getByText('Chưa đủ dữ liệu — chưa kết luận đạt')).toBeVisible();
		await expect(block.getByText('Tất cả tiêu chí đạt theo dữ liệu đã ghi')).toHaveCount(0);
		await expect(block.getByText('Có hồ sơ khu vực sản xuất')).toBeVisible();
		await expect(block.getByText('Có nhật ký sản xuất trong vụ')).toBeVisible();
		await expect(block.getByText('Vật tư hóa chất có kiểm tra an toàn')).toBeVisible();
		await expect(block.getByText('Không còn thời gian cách ly hiệu lực')).toBeVisible();
		await expect(block.getByText('Chưa đủ dữ liệu').first()).toBeVisible();
		await expect(block.getByText(/Gợi ý bổ sung:/).first()).toBeVisible();
		await expect(block.getByText(/VIETGAP_INTERNAL/)).toHaveCount(0);
		await expect(block.getByText(/không phải chứng nhận VietGAP/)).toBeVisible();
		await expect(block.getByRole('button', { name: 'Chạy lại đánh giá' })).toBeVisible();

		await seedPastApplication(page.request, token, unitId);
		const secondResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/safety/checks', 'POST'),
		);
		await block.getByRole('button', { name: 'Chạy lại đánh giá' }).click();
		const secondResponse = await secondResponsePromise;
		expect(secondResponse.status()).toBe(201);
		const complete = (await secondResponse.json()) as {
			verdict: string;
			dataCompleteness: number;
			criteriaKey: string;
			criteriaVersion: number;
			checklist: Array<{ key: string; status: string; reasonCodes: string[] }>;
		};
		expect(complete).toMatchObject({
			verdict: 'A',
			dataCompleteness: 100,
			criteriaKey: 'VIETGAP_INTERNAL',
			criteriaVersion: 1,
		});
		expect(complete.checklist).toHaveLength(4);
		expect(complete.checklist.every((item) => item.status === 'Đạt')).toBe(true);

		await expect(block.getByText('Tất cả tiêu chí đạt theo dữ liệu đã ghi')).toBeVisible();
		await expect(block.getByText('Các lần đánh giá gần đây trong phiên')).toBeVisible();
		await expect(block.getByText('100%', { exact: true })).toBeVisible();
		await expect(block.getByText('Đạt tất cả tiêu chí')).toBeVisible();
		await expect(block.getByText(/không phải chứng nhận VietGAP/)).toBeVisible();

		const otherApi = await playwrightRequest.newContext({ baseURL: API_BASE_URL });
		try {
			const other = await registerAccount(otherApi, {
				loginIdentifier: uniqueEmail('vietgap-other'),
			});
			const cross = await otherApi.post('/safety/checks', {
				headers: { authorization: `Bearer ${other.accessToken}` },
				data: { checkType: 'STANDARDS', unitId, criteriaKey: 'VIETGAP_INTERNAL' },
			});
			expect(cross.status()).toBe(404);
		} finally {
			await otherApi.dispose();
		}
	});
});
