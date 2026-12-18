import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { API_BASE_URL, isApiResponse, registerAccount, uniqueEmail } from './helpers';

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function apiPath(response: { url(): string }): string {
	return new URL(response.url()).pathname;
}

test.describe('Home đọc dữ liệu thật từ backend', () => {
	test('hồ sơ hộ, thời tiết, cảnh báo, tin tức và chi tiết lấy từ API seed', async ({
		page,
		context,
	}) => {
		const displayName = `Hộ API ${randomUUID().slice(0, 8)}`;
		await registerAccount(context.request, {
			loginIdentifier: uniqueEmail('home-real'),
			displayName,
			provinceCode: '01',
			communeCode: '00001',
		});

		const householdResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me', 'GET'),
		);
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		const newsResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/news', 'GET'),
		);

		await page.goto('/home');

		expect((await householdResponse).status()).toBe(200);
		const weatherResponseResult = await weatherResponse;
		expect(weatherResponseResult.status()).toBe(200);
		const weather = await weatherResponseResult.json();
		expect(weather.available).toBe(true);
		expect(weather.snapshot?.current?.temperature_2m).toBe(24.5);
		expect(weather.alerts?.map((alert: { title: string }) => alert.title)).toContain(
			'Mưa lớn tại Hà Nội',
		);

		const newsResponseResult = await newsResponse;
		expect(newsResponseResult.status()).toBe(200);
		const news = await newsResponseResult.json();
		expect(Array.isArray(news)).toBe(true);
		const seedArticle = news.find(
			(article: { slug: string }) => article.slug === 'du-bao-mua-lon-mien-bac',
		);
		expect(seedArticle).toBeTruthy();

		await expect(
			page.getByRole('heading', {
				level: 1,
				name: new RegExp(`Chào buổi sáng.*${escapeRegExp(displayName)}`),
			}),
		).toBeVisible();
		await expect(page.getByText('Phúc Xá, Hà Nội').first()).toBeVisible();
		await expect(page.getByText('24.5°C', { exact: true })).toBeVisible();
		await expect(page.getByText(/Mưa lớn tại Hà Nội/).first()).toBeVisible();
		await page.locator('summary', { hasText: 'Tin tức nhà nông' }).click();
		await expect(page.getByText('Dự báo mưa lớn tại miền Bắc')).toBeVisible();
		await expect(page.getByText('28°C', { exact: true })).toHaveCount(0);

		const detailResponse = page.waitForResponse(
			(response) =>
				apiPath(response) === '/api/v1/news/du-bao-mua-lon-mien-bac' &&
				response.request().method() === 'GET',
		);
		await page
			.getByRole('button', { name: new RegExp(escapeRegExp('Dự báo mưa lớn tại miền Bắc')) })
			.click();
		expect((await detailResponse).status()).toBe(200);
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText('Nông hộ cần kiểm tra rãnh thoát nước trước mưa lớn.');
		await expect(dialog).toContainText('Bản tin thời tiết mẫu MVP — NomoGreen');
		await dialog.getByRole('button', { name: 'Đóng' }).click();
		await expect(dialog).toBeHidden();
	});

	test('nội dung Home đổi theo response API, không phải mảng tĩnh', async ({ page, context }) => {
		await registerAccount(context.request, {
			loginIdentifier: uniqueEmail('home-alt'),
			displayName: 'Hộ Đổi API',
			provinceCode: '01',
			communeCode: '00001',
		});
		const altTitle = `Tin API thay đổi ${randomUUID().slice(0, 8)}`;
		await page.route('**/api/v1/weather/current', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					available: true,
					location: { provinceCode: '01', communeCode: '00001' },
					snapshot: {
						snapshotId: 'alt-snapshot',
						location: { provinceCode: '01', communeCode: '00001' },
						observedAt: '2026-12-17T00:00:00.000Z',
						validFrom: '2026-12-17T00:00:00.000Z',
						validUntil: '2026-12-17T06:00:00.000Z',
						current: {
							temperature_2m: 31.2,
							relative_humidity_2m: 66,
							precipitation: 1.5,
							wind_speed_10m: 9.9,
						},
						hourly: [],
						daily: [],
						source: 'e2e-alt',
						fetchedAt: '2026-12-17T00:00:00.000Z',
					},
					alerts: [
						{
							alertId: 'alt-alert',
							type: 'HEAVY_RAIN',
							severity: 'WARNING',
							title: 'Cảnh báo từ API đổi',
							message: 'Nội dung cảnh báo đổi theo API.',
							validFrom: '2026-12-17T00:00:00.000Z',
							validTo: '2026-12-18T00:00:00.000Z',
							source: 'e2e-alt',
							status: 'ACTIVE',
						},
					],
				}),
			}),
		);
		await page.route(/\/api\/v1\/news(?:\?.*)?$/, (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify([
					{
						articleId: 'alt-article',
						slug: 'tin-api-doi',
						title: altTitle,
						summary: 'Tóm tắt lấy từ API thay đổi.',
						coverMediaId: null,
						category: 'KY_THUAT',
						tags: [],
						regionCodes: ['01'],
						author: 'E2E',
						status: 'PUBLISHED',
						publishedAt: '2026-12-17T03:00:00.000Z',
						revision: 1,
						createdAt: '2026-12-17T03:00:00.000Z',
						updatedAt: '2026-12-17T03:00:00.000Z',
					},
				]),
			}),
		);
		await page.route('**/api/v1/notifications', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ items: [], unreadCount: 3 }),
			}),
		);

		await page.goto('/home');

		await expect(page.getByText('31.2°C')).toBeVisible();
		await expect(page.getByText(/Cảnh báo từ API đổi/)).toBeVisible();
		await page.locator('summary', { hasText: 'Tin tức nhà nông' }).click();
		await expect(page.getByText(altTitle)).toBeVisible();
		await expect(page.getByText('Dự báo mưa lớn tại miền Bắc')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Thông báo, 3 tin mới' })).toBeVisible();
	});

	test('đánh dấu đã đọc gọi backend, cập nhật số đếm và badge Home', async ({
		page,
		context,
		request,
	}) => {
		const email = uniqueEmail('home-noti');
		const session = await registerAccount(context.request, {
			loginIdentifier: email,
			displayName: 'Hộ Thông Báo',
			provinceCode: '79',
			communeCode: '26734',
		});

		const editorLogin = await request.post(`${API_BASE_URL}/auth/login`, {
			data: {
				loginIdentifier: process.env.E2E_EDITOR_IDENTIFIER ?? 'editor@nomogreen.local',
				password: process.env.E2E_EDITOR_PASSWORD ?? 'NomoGreen@123',
			},
		});
		expect(editorLogin.status()).toBe(200);
		const { accessToken: editorToken } = await editorLogin.json();

		const unique = randomUUID();
		const now = new Date();
		const validFrom = new Date(now.getTime() - 60_000).toISOString();
		const validUntil = new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString();
		const alertValidTo = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
		const titles = [`Cảnh báo E2E ${unique}`, `Cảnh báo E2E b ${unique}`];
		const ingest = await request.post(`${API_BASE_URL}/weather/ingest`, {
			headers: { authorization: `Bearer ${editorToken}` },
			data: {
				provinceCode: '79',
				communeCode: '26734',
				observedAt: now.toISOString(),
				validFrom,
				validUntil,
				current: {
					temperature_2m: 30.1,
					relative_humidity_2m: 72,
					precipitation: 0,
					wind_speed_10m: 5.4,
				},
				hourly: [],
				daily: [],
				source: 'e2e-home-real',
				alerts: titles.map((title, index) => ({
					provinceCodes: ['79'],
					communeCodes: ['26734'],
					type: 'HEAVY_RAIN',
					severity: 'WARNING',
					title,
					message: `Nội dung cảnh báo E2E ${index + 1}.`,
					validFrom,
					validTo: alertValidTo,
					source: 'e2e-home-real',
					externalAlertId: `e2e-${unique}-${index}`,
				})),
			},
		});
		expect([200, 201]).toContain(ingest.status());

		const notificationsBody: {
			items: Array<{ notificationId: string; title: string; readAt: string | null }>;
			unreadCount: number;
		} = { items: [], unreadCount: 0 };
		await expect
			.poll(
				async () => {
					const response = await request.get(`${API_BASE_URL}/notifications`, {
						headers: { authorization: `Bearer ${session.accessToken}` },
					});
					if (!response.ok()) return -1;
					const body = await response.json();
					notificationsBody.items = body.items ?? [];
					notificationsBody.unreadCount = body.unreadCount ?? 0;
					return notificationsBody.unreadCount;
				},
				{ timeout: 15_000 },
			)
			.toBe(2);

		await page.goto('/home');
		await expect(page.getByRole('button', { name: 'Thông báo, 2 tin mới' })).toBeVisible();
		await page.getByRole('button', { name: 'Thông báo, 2 tin mới' }).click();

		await expect(page).toHaveURL(/\/notifications$/);
		await expect(page.getByText(titles[0])).toBeVisible();
		await expect(page.getByText(titles[1])).toBeVisible();
		await expect(page.getByRole('tab', { name: /Thời tiết/ })).toContainText(/2\s*chưa đọc/);

		const firstItem = notificationsBody.items.find((item) => item.title === titles[0]);
		expect(firstItem).toBeTruthy();
		const firstItemId = firstItem?.notificationId ?? '';
		const readResponse = page.waitForResponse(
			(response) =>
				apiPath(response) === `/api/v1/notifications/${firstItemId}/read` &&
				response.request().method() === 'PATCH',
		);
		await page.getByRole('button', { name: new RegExp(escapeRegExp(titles[0])) }).click();
		expect((await readResponse).status()).toBe(200);
		await expect(page.getByRole('tab', { name: /Thời tiết/ })).toContainText(/1\s*chưa đọc/);

		const readAllResponse = page.waitForResponse(
			(response) =>
				apiPath(response) === '/api/v1/notifications/read-all' &&
				response.request().method() === 'POST',
		);
		await page.getByRole('button', { name: 'Đánh dấu đã đọc' }).click();
		expect((await readAllResponse).status()).toBe(200);
		await expect(page.getByRole('tab', { name: /Thời tiết/ })).not.toContainText('chưa đọc');
		await expect(page.getByRole('button', { name: 'Đánh dấu đã đọc' })).toBeDisabled();

		const backendCheck = await request.get(`${API_BASE_URL}/notifications`, {
			headers: { authorization: `Bearer ${session.accessToken}` },
		});
		expect(backendCheck.status()).toBe(200);
		expect((await backendCheck.json()).unreadCount).toBe(0);

		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('button', { name: 'Thông báo', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: /Thông báo, \d+ tin mới/ })).toHaveCount(0);
	});

	test('chuyển hộ A → logout → hộ B trong 30s không còn cache dữ liệu hộ A', async ({
		page,
		context,
		request,
	}) => {
		const unique = randomUUID();
		const aName = `Hộ A ${unique.slice(0, 8)}`;
		const bName = `Hộ B ${unique.slice(0, 8)}`;
		const bEmail = uniqueEmail('home-switch-b');
		const aSession = await registerAccount(context.request, {
			loginIdentifier: uniqueEmail('home-switch-a'),
			displayName: aName,
			provinceCode: '92',
			communeCode: '31168',
		});
		await registerAccount(request, {
			loginIdentifier: bEmail,
			displayName: bName,
			provinceCode: '48',
			communeCode: '20194',
		});

		const editorLogin = await request.post(`${API_BASE_URL}/auth/login`, {
			data: {
				loginIdentifier: process.env.E2E_EDITOR_IDENTIFIER ?? 'editor@nomogreen.local',
				password: process.env.E2E_EDITOR_PASSWORD ?? 'NomoGreen@123',
			},
		});
		expect(editorLogin.status()).toBe(200);
		const { accessToken: editorToken } = await editorLogin.json();
		const now = new Date();
		const validFrom = new Date(now.getTime() - 60_000).toISOString();
		const validUntil = new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString();
		const alertTitle = `Cảnh báo hộ A ${unique}`;
		const ingest = await request.post(`${API_BASE_URL}/weather/ingest`, {
			headers: { authorization: `Bearer ${editorToken}` },
			data: {
				provinceCode: '92',
				communeCode: '31168',
				observedAt: now.toISOString(),
				validFrom,
				validUntil,
				current: {
					temperature_2m: 29.9,
					relative_humidity_2m: 74,
					precipitation: 1.1,
					wind_speed_10m: 4.2,
				},
				hourly: [],
				daily: [],
				source: 'e2e-home-switch',
				alerts: [
					{
						provinceCodes: ['92'],
						communeCodes: ['31168'],
						type: 'HEAVY_RAIN',
						severity: 'WARNING',
						title: alertTitle,
						message: 'Cảnh báo chỉ thuộc hộ A.',
						validFrom,
						validTo: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
						source: 'e2e-home-switch',
						externalAlertId: `e2e-switch-${unique}`,
					},
				],
			},
		});
		expect([200, 201]).toContain(ingest.status());

		await expect
			.poll(
				async () => {
					const response = await request.get(`${API_BASE_URL}/notifications`, {
						headers: { authorization: `Bearer ${aSession.accessToken}` },
					});
					if (!response.ok()) return -1;
					const body = await response.json();
					return (
						body.items?.filter((item: { title: string }) => item.title === alertTitle).length ?? 0
					);
				},
				{ timeout: 15_000 },
			)
			.toBe(1);

		await page.goto('/home');
		await expect(
			page.getByRole('heading', { level: 1, name: new RegExp(escapeRegExp(aName)) }),
		).toBeVisible();
		await expect(page.getByText('Ninh Kiều, Cần Thơ').first()).toBeVisible();
		await expect(page.getByText('29.9°C', { exact: true })).toBeVisible();
		await expect(page.getByText(new RegExp(escapeRegExp(alertTitle))).first()).toBeVisible();
		await expect(page.getByRole('button', { name: /Thông báo, \d+ tin mới/ })).toBeVisible();
		const switchedWithin = Date.now();

		await page.goto('/profile');
		await page.getByRole('button', { name: 'Đăng xuất' }).click();
		const logoutResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/logout', 'POST'),
		);
		await page.getByRole('alertdialog').getByRole('button', { name: 'Đăng xuất' }).click();
		expect((await logoutResponse).status()).toBe(204);
		await expect(page).toHaveURL(/\/login$/);

		const bWeather = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		const bNotifications = page.waitForResponse((response) =>
			isApiResponse(response, '/notifications', 'GET'),
		);
		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill(bEmail);
		await page.getByLabel('Mật khẩu', { exact: true }).fill('MatKhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page).toHaveURL(/\/home$/);
		expect((await bWeather).status()).toBe(200);
		expect((await bNotifications).status()).toBe(200);

		await expect(
			page.getByRole('heading', { level: 1, name: new RegExp(escapeRegExp(bName)) }),
		).toBeVisible();
		await expect(page.getByText('Hải Châu, Đà Nẵng').first()).toBeVisible();
		await expect(page.getByText('26.8°C', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Thông báo', exact: true })).toBeVisible();
		await expect(page.getByText(aName)).toHaveCount(0);
		await expect(page.getByText('Ninh Kiều, Cần Thơ')).toHaveCount(0);
		await expect(page.getByText('29.9°C', { exact: true })).toHaveCount(0);
		await expect(page.getByText(new RegExp(escapeRegExp(alertTitle)))).toHaveCount(0);
		expect(Date.now() - switchedWithin).toBeLessThan(30_000);
	});
});
