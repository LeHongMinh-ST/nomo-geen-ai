import type { Response } from '@playwright/test';
import { expect, test } from '../fixtures';
import { API_BASE_URL, CSRF_COOKIE_NAME, isApiResponse, REFRESH_COOKIE_NAME } from '../helpers';

const API_COOKIE_URL = `${new URL(API_BASE_URL).origin}/api/v1/auth`;

test.describe('Cá nhân, thông tin, cài đặt và hỗ trợ', () => {
	test('bottom nav Hồ sơ vườn mở /farm làm trang hồ sơ', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('button', { name: 'Hồ sơ vườn' }).click();
		await expect(page).toHaveURL(/\/farm$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Thêm nơi trồng, nuôi' })).toBeVisible();
		for (const label of ['Thông tin cá nhân', 'Cài đặt', 'Hỗ trợ', 'Đăng xuất']) {
			await expect(page.getByRole('button', { name: new RegExp(`^${label}`) })).toBeVisible();
		}

		await page.getByRole('button', { name: /^Cài đặt/ }).click();
		await expect(page).toHaveURL(/\/profile\/settings$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
	});

	test('Xem thông tin cá nhân dùng dữ liệu phiên thật và nói để sửa thông tin', async ({
		page,
	}) => {
		await page.goto('/profile');
		await page.getByRole('button', { name: /^Thông tin cá nhân/ }).click();
		await expect(page).toHaveURL(/\/profile\/info$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Thông tin cá nhân' })).toBeVisible();

		await expect(page.getByText('Họ và tên')).toBeVisible();
		await expect(page.getByText('Nguyễn Thị Lan')).toBeVisible();
		await expect(page.getByText('Tài khoản')).toBeVisible();
		await expect(page.getByText('Địa bàn')).toBeVisible();
		await expect(page.getByText('Ba Đình, Hà Nội')).toBeVisible();
		await expect(page.getByText('Ví dụ: “Sửa họ tên thành Nguyễn Văn A”')).toBeVisible();
		await expect(page.getByText('0912 345 678')).toHaveCount(0);

		await page.getByRole('button', { name: 'Nói để sửa thông tin' }).click();
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await expect(page.getByText(/muốn sửa thông tin nào của hồ sơ hộ/i)).toBeVisible();
	});

	test('/ai?q=... chuyển hướng sang /voice và mở câu hỏi sửa hồ sơ', async ({ page }) => {
		const prompt = 'Tôi muốn sửa thông tin cá nhân';
		await page.goto(`/ai?q=${encodeURIComponent(prompt)}`);
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await expect(page.getByText(/muốn sửa thông tin nào của hồ sơ hộ/i)).toBeVisible();
	});

	test('Sửa thông tin cá nhân thủ công: validation, PATCH /households/me, rows và server cập nhật', async ({
		page,
		authSession,
	}) => {
		await page.goto('/profile/info');
		await expect(page.getByRole('heading', { level: 1, name: 'Thông tin cá nhân' })).toBeVisible();
		await page.getByRole('button', { name: 'Sửa thủ công' }).click();
		await expect(page.getByRole('button', { name: 'Đóng form sửa' })).toBeVisible();

		const nameInput = page.getByLabel('Họ và tên');
		await expect(nameInput).toHaveValue('Nguyễn Thị Lan');
		await nameInput.fill('   ');
		await page.getByRole('button', { name: 'Lưu thông tin' }).click();
		await expect(page.getByText('Vui lòng nhập họ và tên.')).toBeVisible();
		await expect(nameInput).toHaveAttribute('aria-invalid', 'true');
		await expect(nameInput).toBeFocused();

		await nameInput.fill('Nguyễn Văn Minh');
		await page.getByRole('button', { name: 'Sản xuất an toàn' }).click();
		await page.getByText('Phụ nữ mang thai', { exact: true }).click();
		await expect(page.getByRole('checkbox', { name: 'Phụ nữ mang thai' })).toBeChecked();
		await page.getByRole('button', { name: /Tỉnh\/Thành phố/ }).click();
		await page.getByRole('option', { name: 'Hồ Chí Minh' }).click();
		await page.getByRole('button', { name: /Xã\/Phường/ }).click();
		await page.getByRole('option', { name: 'Bến Thành' }).click();

		const patchPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me', 'PATCH'),
		);
		await page.getByRole('button', { name: 'Lưu thông tin' }).click();
		const patchResponse = await patchPromise;
		expect(patchResponse.status()).toBe(200);
		expect(await patchResponse.json()).toMatchObject({
			displayName: 'Nguyễn Văn Minh',
			provinceCode: '79',
			communeCode: '26743',
			goals: ['safe_produce'],
			sensitiveGroups: ['pregnant'],
		});

		await expect(page.getByText('Đã cập nhật thông tin cá nhân.')).toBeVisible();
		await expect(page.getByText('Nguyễn Văn Minh')).toBeVisible();
		await expect(page.getByText('Bến Thành, Hồ Chí Minh')).toBeVisible();
		await expect(page.getByText('Sản xuất an toàn')).toBeVisible();
		await expect(page.getByText('Phụ nữ mang thai')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Sửa thủ công' })).toBeVisible();

		const serverResponse = await page.request.get(`${API_BASE_URL}/households/me`, {
			headers: { authorization: `Bearer ${authSession.accessToken}` },
		});
		expect(serverResponse.ok()).toBe(true);
		const serverBody = (await serverResponse.json()) as {
			household: {
				displayName: string;
				provinceCode: string;
				communeCode: string;
				goals: string[];
				sensitiveGroups: string[];
			};
		};
		expect(serverBody.household).toMatchObject({
			displayName: 'Nguyễn Văn Minh',
			provinceCode: '79',
			communeCode: '26743',
			goals: ['safe_produce'],
			sensitiveGroups: ['pregnant'],
		});

		await page.reload();
		await expect(page.getByText('Nguyễn Văn Minh')).toBeVisible();
		await expect(page.getByText('Bến Thành, Hồ Chí Minh')).toBeVisible();
		await expect(page.getByText('Sản xuất an toàn')).toBeVisible();
		await expect(page.getByText('Phụ nữ mang thai')).toBeVisible();
	});

	test('Cài đặt lưu chữ to, đọc to câu trả lời và thông báo qua reload', async ({ page }) => {
		await page.goto('/profile/settings');
		await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();

		const largeText = page.getByRole('switch', { name: /Chữ to/ });
		const notifications = page.getByRole('switch', { name: /Thông báo/ });
		const readAnswers = page.getByRole('switch', { name: /Đọc to câu trả lời/ });
		await expect(largeText).toHaveAttribute('aria-checked', 'false');
		await expect(notifications).toHaveAttribute('aria-checked', 'true');
		await expect(readAnswers).toBeVisible();
		await expect(readAnswers).toHaveAttribute('aria-checked', 'true');
		await expect(page.getByRole('button', { name: /Giọng đọc Việt Nam/ })).toHaveCount(0);

		const largeTextPatch = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me/preferences', 'PATCH'),
		);
		await largeText.click();
		const largeTextResponse: Response = await largeTextPatch;
		expect(largeTextResponse.status()).toBe(200);
		expect((await largeTextResponse.json()).textScale).toBe('large');

		const notificationsPatch = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me/preferences', 'PATCH'),
		);
		await notifications.click();
		const notificationsResponse: Response = await notificationsPatch;
		expect(notificationsResponse.status()).toBe(200);
		expect((await notificationsResponse.json()).notifyWeather).toBe(false);

		await expect(largeText).toHaveAttribute('aria-checked', 'true');
		await expect(page.locator('html')).toHaveAttribute('data-text-scale', 'large');
		await expect(notifications).toHaveAttribute('aria-checked', 'false');

		await page.reload();
		await expect(page.getByRole('switch', { name: /Chữ to/ })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		await expect(page.locator('html')).toHaveAttribute('data-text-scale', 'large');
		await expect(page.getByRole('switch', { name: /Thông báo/ })).toHaveAttribute(
			'aria-checked',
			'false',
		);
	});

	test('Hỗ trợ gọi tổng đài và phiên bản', async ({ page }) => {
		await page.goto('/profile');
		await page.getByRole('button', { name: /^Hỗ trợ/ }).click();
		await expect(page).toHaveURL(/\/profile\/support$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hỗ trợ' })).toBeVisible();

		const hotline = page.getByRole('link', { name: /Gọi tổng đài 1800 6868/ });
		await expect(hotline).toHaveAttribute('href', 'tel:18006868');
		await expect(hotline).toContainText('Miễn phí · 7:00 – 21:00 hằng ngày');
		await expect(page.getByText('NomoGreen phiên bản 1.0.0 (MVP)')).toBeVisible();
	});

	test('Đăng xuất hỏi xác nhận, xoá cookie và quay về đăng nhập', async ({ page, context }) => {
		await page.goto('/profile');
		const logoutResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/logout', 'POST'),
		);
		await page.getByRole('button', { name: 'Đăng xuất' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'Đăng xuất' }).click();
		expect((await logoutResponse).status()).toBe(204);
		await expect(page).toHaveURL(/\/login$/);
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chào mừng bạn trở lại' }),
		).toBeVisible();
		const cookies = await context.cookies(API_COOKIE_URL);
		expect(cookies.some((cookie) => cookie.name === REFRESH_COOKIE_NAME)).toBe(false);
		expect(cookies.some((cookie) => cookie.name === CSRF_COOKIE_NAME)).toBe(false);
		const storage = await page.evaluate(() => ({
			local: { ...window.localStorage },
			session: { ...window.sessionStorage },
		}));
		expect(Object.keys(storage.local).some((key) => key.startsWith('nomogreen-auth'))).toBe(false);
		expect(JSON.stringify(storage)).not.toContain('refreshToken');
	});

	test('PATCH lỗi thì rollback công tắc và hiển thị lỗi, bật lại được', async ({ page }) => {
		await page.goto('/profile/settings');
		const largeText = page.getByRole('switch', { name: /Chữ to/ });
		await expect(largeText).toHaveAttribute('aria-checked', 'false');

		let failOnce = true;
		await page.route('**/api/v1/households/me/preferences', async (route) => {
			if (failOnce) {
				failOnce = false;
				await route.fulfill({
					status: 500,
					contentType: 'application/json',
					body: JSON.stringify({
						statusCode: 500,
						error: 'Internal Server Error',
						code: 'INTERNAL_ERROR',
						message: 'Máy chủ bận, thử lại sau.',
					}),
				});
				return;
			}
			await route.continue();
		});

		await largeText.click();
		await expect(page.getByRole('alert')).toContainText('Máy chủ bận, thử lại sau.');
		await expect(largeText).toHaveAttribute('aria-checked', 'false');
		await expect(page.locator('html')).not.toHaveAttribute('data-text-scale', 'large');

		const retry = page.waitForResponse(
			(response) =>
				isApiResponse(response, '/households/me/preferences', 'PATCH') && response.status() === 200,
		);
		await largeText.click();
		expect((await retry).status()).toBe(200);
		await expect(largeText).toHaveAttribute('aria-checked', 'true');
		await expect(page.locator('html')).toHaveAttribute('data-text-scale', 'large');
	});

	test('toggle nhanh được tuần tự hoá và lần cuối thắng', async ({ page }) => {
		await page.goto('/profile/settings');
		const largeText = page.getByRole('switch', { name: /Chữ to/ });
		const sent: string[] = [];
		let patchCount = 0;
		const firstRequestGate = Promise.withResolvers<void>();
		const firstRequestArrived = Promise.withResolvers<void>();
		await page.route('**/api/v1/households/me/preferences', async (route) => {
			patchCount += 1;
			const body = route.request().postDataJSON() as { textScale?: string };
			sent.push(body.textScale ?? '');
			if (patchCount === 1) {
				firstRequestArrived.resolve();
				await firstRequestGate.promise;
			}
			await route.continue();
		});

		await largeText.click();
		await largeText.click();
		await firstRequestArrived.promise;
		expect(sent).toEqual(['large']);
		await expect(largeText).toHaveAttribute('aria-checked', 'false');
		await expect(page.locator('html')).not.toHaveAttribute('data-text-scale', 'large');

		firstRequestGate.resolve();
		await expect.poll(() => sent).toEqual(['large', 'normal']);
		await expect(largeText).toHaveAttribute('aria-checked', 'false');
		await expect(page.locator('html')).not.toHaveAttribute('data-text-scale', 'large');
	});
});
