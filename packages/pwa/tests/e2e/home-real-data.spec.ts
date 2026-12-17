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
	test('hồ sơ hộ, thời tiết, cảnh báo, tin tức và chi tiết lấy từ API', async ({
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
		const weather = await (await weatherResponse).json();
		const news = await (await newsResponse).json();

		await expect(
			page.getByRole('heading', {
				level: 1,
				name: new RegExp(`Chào buổi sáng.*${escapeRegExp(displayName)}`),
			}),
		).toBeVisible();
		await expect(page.getByText('Phúc Xá, Hà Nội').first()).toBeVisible();
		await expect(page.getByText('28°C')).toHaveCount(0);

		if (weather.available && weather.snapshot) {
			const temp = weather.snapshot.current?.temperature_2m;
			expect(typeof temp).toBe('number');
			const label = Number.isInteger(temp) ? String(temp) : temp.toFixed(1);
			await expect(page.getByText(`${label}°C`)).toBeVisible();
			if (weather.alerts?.length > 0) {
				await expect(page.getByText(weather.alerts[0].title).first()).toBeVisible();
			} else {
				await expect(page.getByText('Hiện không có cảnh báo thời tiết.')).toBeVisible();
			}
		} else {
			await expect(page.getByText('Chưa cập nhật được thời tiết cho địa bàn này.')).toBeVisible();
		}

		expect(Array.isArray(news)).toBe(true);
		if (news.length > 0) {
			const article = news[0];
			await expect(page.getByText(article.title)).toBeVisible();
			const detailResponse = page.waitForResponse(
				(response) =>
					apiPath(response) === `/api/v1/news/${article.slug}` &&
					response.request().method() === 'GET',
			);
			await page.getByRole('button', { name: new RegExp(escapeRegExp(article.title)) }).click();
			const detail = await (await detailResponse).json();
			const dialog = page.getByRole('dialog');
			await expect(dialog).toBeVisible();
			await expect(dialog).toContainText(detail.bodyBlocks?.[0]?.text ?? detail.summary);
			await expect(dialog).toContainText(detail.sources?.[0]?.title ?? '');
			await dialog.getByRole('button', { name: 'Đóng' }).click();
			await expect(dialog).toBeHidden();
		} else {
			await expect(page.getByText('Chưa có tin tức')).toBeVisible();
		}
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
});
