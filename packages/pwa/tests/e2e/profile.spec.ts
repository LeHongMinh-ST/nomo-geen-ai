import type { Response } from '@playwright/test';
import { expect, test } from './fixtures';
import { API_BASE_URL, CSRF_COOKIE_NAME, isApiResponse, REFRESH_COOKIE_NAME } from './helpers';

const API_COOKIE_URL = `${new URL(API_BASE_URL).origin}/api/v1/auth`;

test.describe('Cá nhân, thông tin, cài đặt và hỗ trợ', () => {
	test('bottom nav Cá nhân mở hub và các lối vào khớp mock', async ({ page }) => {
		await page.goto('/home');
		const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
		await nav.getByRole('button', { name: 'Cá nhân' }).click();
		await expect(page).toHaveURL(/\/profile$/);

		await expect(page.getByRole('heading', { level: 1, name: 'Nguyễn Thị Lan' })).toBeVisible();
		await expect(page.getByText('Xem thông tin cá nhân')).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Quản lý cá nhân' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 2, name: 'Cài đặt & hỗ trợ' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Vườn nhà tôi' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Tiện ích' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Lịch sử hỏi đáp' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Nhật ký' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Cài đặt', exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Hỗ trợ', exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
		await expect(nav.getByRole('button', { name: 'Cá nhân' })).toHaveAttribute(
			'aria-current',
			'page',
		);

		await page.getByRole('link', { name: 'Vườn nhà tôi' }).click();
		await expect(page).toHaveURL(/\/farm$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
	});

	test('Xem thông tin cá nhân, đổi ảnh và nói để sửa thông tin', async ({ page }) => {
		await page.goto('/profile');
		await page.getByRole('link', { name: /Xem thông tin cá nhân/ }).click();
		await expect(page).toHaveURL(/\/profile\/info$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Thông tin cá nhân' })).toBeVisible();

		await expect(page.getByText('Họ và tên')).toBeVisible();
		await expect(page.getByText('Nguyễn Thị Lan')).toBeVisible();
		await expect(page.getByText('Số điện thoại')).toBeVisible();
		await expect(page.getByText('0912 345 678')).toBeVisible();
		await expect(page.getByText('Năm sinh', { exact: true })).toBeVisible();
		await expect(page.getByText('1968', { exact: true })).toBeVisible();
		await expect(page.getByText('Xã Uy Nỗ, Đông Anh, Hà Nội')).toBeVisible();
		await expect(page.getByText('Ví dụ: “Sửa năm sinh thành 1969”')).toBeVisible();

		await page.getByRole('button', { name: 'Đổi ảnh đại diện' }).click();
		await expect(page.getByText('Đổi ảnh đại diện sẽ sớm hoạt động.')).toBeVisible();

		await page.getByRole('button', { name: 'Nói để sửa thông tin' }).click();
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
	});

	test('Cài đặt lưu chữ to, toggles và vùng giọng nói qua reload', async ({ page }) => {
		await page.goto('/profile/settings');
		await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();

		const largeText = page.getByRole('switch', { name: /Chữ to/ });
		const readAnswers = page.getByRole('switch', { name: /Đọc to câu trả lời/ });
		const notifications = page.getByRole('switch', { name: /Thông báo/ });
		await expect(largeText).toHaveAttribute('aria-checked', 'false');
		await expect(readAnswers).toHaveAttribute('aria-checked', 'true');
		await expect(notifications).toHaveAttribute('aria-checked', 'true');

		const largeTextPatch = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me/preferences', 'PATCH'),
		);
		await largeText.click();
		const largeTextResponse: Response = await largeTextPatch;
		expect(largeTextResponse.status()).toBe(200);
		expect((await largeTextResponse.json()).textScale).toBe('large');

		const readAnswersPatch = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me/preferences', 'PATCH'),
		);
		await readAnswers.click();
		const readAnswersResponse: Response = await readAnswersPatch;
		expect(readAnswersResponse.status()).toBe(200);
		expect((await readAnswersResponse.json()).voiceEnabled).toBe(false);

		await expect(largeText).toHaveAttribute('aria-checked', 'true');
		await expect(page.locator('html')).toHaveAttribute('data-text-scale', 'large');
		await expect(readAnswers).toHaveAttribute('aria-checked', 'false');

		const voiceRow = page.getByRole('button', { name: /Giọng nói/ });
		await expect(voiceRow).toContainText('Miền Bắc');
		await voiceRow.click();
		await expect(page.getByRole('heading', { name: 'Chọn vùng giọng' })).toBeVisible();
		await page.getByRole('button', { name: 'Miền Nam' }).click();
		await expect(voiceRow).toContainText('Miền Nam');

		await page.reload();
		await expect(page.getByRole('switch', { name: /Chữ to/ })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		await expect(page.locator('html')).toHaveAttribute('data-text-scale', 'large');
		await expect(page.getByRole('switch', { name: /Đọc to câu trả lời/ })).toHaveAttribute(
			'aria-checked',
			'false',
		);
		await expect(page.getByRole('button', { name: /Giọng nói/ })).toContainText('Miền Nam');
	});

	test('Hỗ trợ gọi tổng đài, các mục trợ giúp và phiên bản', async ({ page }) => {
		await page.goto('/profile');
		await page.getByRole('link', { name: 'Hỗ trợ', exact: true }).click();
		await expect(page).toHaveURL(/\/profile\/support$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hỗ trợ' })).toBeVisible();

		const hotline = page.getByRole('link', { name: /Gọi tổng đài 1800 6868/ });
		await expect(hotline).toHaveAttribute('href', 'tel:18006868');
		await expect(hotline).toContainText('Miễn phí · 7:00 – 21:00 hằng ngày');
		await expect(page.getByRole('button', { name: 'Hướng dẫn sử dụng' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Điều khoản & quyền riêng tư' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Góp ý cho NomoGreen' })).toBeVisible();
		await expect(page.getByText('NomoGreen phiên bản 1.0.0 (MVP)')).toBeVisible();

		await page.getByRole('button', { name: 'Góp ý cho NomoGreen' }).click();
		await expect(page.getByText('Góp ý cho NomoGreen đang được hoàn thiện.')).toBeVisible();
	});

	test('Đăng xuất hỏi xác nhận, xoá cookie và quay về đăng nhập', async ({ page, context }) => {
		await page.goto('/profile');
		const trigger = page.getByRole('button', { name: 'Đăng xuất' });
		await trigger.click();
		const confirm = page.getByRole('alertdialog');
		await expect(confirm.getByText('Đăng xuất?')).toBeVisible();
		await expect(
			confirm.getByText('Cô sẽ cần đăng nhập lại để tiếp tục dùng NomoGreen.'),
		).toBeVisible();
		await confirm.getByRole('button', { name: 'Ở lại' }).click();
		await expect(confirm).toBeHidden();
		await expect(page).toHaveURL(/\/profile$/);

		await trigger.click();
		const logoutResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/logout', 'POST'),
		);
		await page.getByRole('alertdialog').getByRole('button', { name: 'Đăng xuất' }).click();
		expect((await logoutResponse).status()).toBe(204);
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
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
		await page.route('**/api/v1/households/me/preferences', async (route) => {
			patchCount += 1;
			const body = route.request().postDataJSON() as { textScale?: string };
			sent.push(body.textScale ?? '');
			if (patchCount === 1) {
				const { promise, resolve } = Promise.withResolvers<void>();
				setTimeout(resolve, 150);
				await promise;
			}
			await route.continue();
		});

		await largeText.click();
		await largeText.click();

		await expect.poll(() => sent).toEqual(['large', 'normal']);
		await expect(largeText).toHaveAttribute('aria-checked', 'false');
		await expect(page.locator('html')).not.toHaveAttribute('data-text-scale', 'large');
	});
});
