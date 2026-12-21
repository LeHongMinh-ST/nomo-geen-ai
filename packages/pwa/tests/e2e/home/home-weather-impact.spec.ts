import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '../fixtures';
import { API_BASE_URL, ingestWeather, isApiResponse } from '../helpers';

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

async function apiGet<T>(request: APIRequestContext, token: string, path: string): Promise<T> {
	const response = await request.get(`${API_BASE_URL}${path}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as T;
}

async function seedCabbageUnit(request: APIRequestContext, token: string): Promise<string> {
	const unique = randomUUID();
	const session = await apiPost<{ sessionId: string }>(request, token, '/capture/sessions', {
		screen: 'home',
	});
	expect(session.status).toBe(201);
	const plantingTurn = await apiPost<{
		state: string;
		options?: Array<{ value: string; label: string }>;
	}>(request, token, `/capture/sessions/${session.body.sessionId}/turns`, {
		clientTurnId: `weather-impact-plant-${unique}`,
		modality: 'TEXT',
		text: 'Hôm nay tôi vừa trồng 1 luống rau cải',
	});
	expect(plantingTurn.status).toBe(201);
	const cabbage = plantingTurn.body.options?.find((option) => option.label === 'Cải ngọt');
	if (!cabbage) throw new Error('Missing Cải ngọt option for planting seed');
	const chip = await apiPost<{ state: string; draftVersion: number }>(
		request,
		token,
		`/capture/sessions/${session.body.sessionId}/turns`,
		{
			clientTurnId: `weather-impact-chip-${unique}`,
			modality: 'CHIP',
			chip: { slot: 'species', value: cabbage.value, label: cabbage.label },
		},
	);
	expect(chip.status).toBe(201);
	expect(chip.body.state).toBe('CONFIRMING');
	const confirmed = await apiPost<{
		createdRefs: Array<{ entityType: string; id?: string; unitId?: string }>;
	}>(request, token, `/capture/sessions/${session.body.sessionId}/confirm`, {
		draftVersion: chip.body.draftVersion,
		idempotencyKey: `weather-impact-confirm-${unique}`,
	});
	expect(confirmed.status).toBe(201);
	const unitRef = confirmed.body.createdRefs.find((ref) => ref.entityType === 'PRODUCTION_UNIT');
	const unitId = unitRef?.id ?? unitRef?.unitId;
	if (unitId) return unitId;
	const units = await apiGet<Array<{ id: string; speciesLabel: string }>>(
		request,
		token,
		'/farm-records/units',
	);
	const fallback = units.find((unit) => unit.speciesLabel === 'Cải ngọt')?.id;
	if (!fallback) throw new Error('Missing created production unit');
	return fallback;
}

test.describe('Home cảnh báo thời tiết → tác động theo đơn vị', () => {
	test('hiển thị cảnh báo, impact theo unit và khuyến nghị từ backend thật', async ({
		page,
		request,
		authSession,
	}) => {
		const unitId = await seedCabbageUnit(page.request, authSession.accessToken);
		await ingestWeather(request, {
			provinceCode: '01',
			communeCode: '00004',
			source: 'e2e-weather-impact',
			current: {
				temperature_2m: 24.5,
				relative_humidity_2m: 78,
				precipitation: 0.2,
				wind_speed_10m: 6.1,
			},
			alerts: [
				{
					type: 'HEAVY_RAIN',
					severity: 'WARNING',
					title: 'Mưa lớn tại Hà Nội',
					message: 'Dự báo mưa lớn trong 24 giờ tới.',
				},
			],
		});

		const weatherResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		const weatherResponse = await weatherResponsePromise;
		expect(weatherResponse.status()).toBe(200);
		const weather = await weatherResponse.json();
		expect(weather.policyVersion).toBe('weather-impact.v1');
		expect(weather.affectedUnitIds).toContain(unitId);
		expect(weather.impacts).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: 'HEAVY_RAIN.GENERIC',
					unitId: null,
					policyVersion: 'weather-impact.v1',
				}),
				expect.objectContaining({
					code: 'HEAVY_RAIN.CROP.LEAFY',
					unitId,
					policyVersion: 'weather-impact.v1',
				}),
			]),
		);
		const unitImpact = weather.impacts.find(
			(item: { unitId: string | null }) => item.unitId === unitId,
		);
		expect(unitImpact.recommendation).toContain('Che phủ luống');
		expect(unitImpact.description).toContain('Cây/con non');

		const weatherSection = page.getByRole('region', { name: 'Thời tiết hôm nay' });
		await expect(weatherSection.getByText(/Mưa lớn tại Hà Nội/).first()).toBeVisible();
		await expect(
			weatherSection.getByRole('heading', { name: 'Tác động & khuyến nghị' }),
		).toBeVisible();
		await expect(weatherSection.getByText('Toàn hộ')).toBeVisible();
		await expect(weatherSection.getByText('Cải ngọt').first()).toBeVisible();
		await expect(weatherSection.getByText(unitImpact.description)).toBeVisible();
		await expect(weatherSection.getByText(/Khuyến nghị: Che phủ luống/)).toBeVisible();
	});
});
