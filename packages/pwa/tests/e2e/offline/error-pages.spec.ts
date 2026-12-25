import { expect, test } from '../fixtures';

test.describe('Trang lỗi 400, 404, 500', () => {
	for (const [status, url, title] of [
		[400, '/design-system?error=400', 'Thông tin gửi lên chưa đúng'],
		[404, '/khong-ton-tai', 'Không tìm thấy trang này'],
		[500, '/design-system?error=500', 'NomoGreen đang gặp trục trặc'],
	] as const) {
		test(`${status} hiện đúng nội dung và về được Trang chủ`, async ({ page }) => {
			await page.goto(url);
			await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
			await expect(page.getByText('Mã lỗi')).toHaveCount(0);
			await expect(page.getByRole('link', { name: /Gọi hỗ trợ/ })).toHaveAttribute(
				'href',
				'tel:18006868',
			);
			await page.getByRole('link', { name: 'Về Trang chủ' }).click();
			await expect(page).toHaveURL(/\/home$/);
		});
	}

	// Older iPhones have no Navigation API, so back relies on the referrer there.
	for (const legacy of [false, true]) {
		test(`nút quay lại về đúng trang trước${legacy ? ' trên iPhone cũ' : ''}`, async ({ page }) => {
			if (legacy) {
				await page.addInitScript(() => {
					Object.defineProperty(window, 'navigation', { value: undefined });
				});
			}
			for (const [url, button] of [
				['/khong-ton-tai', 'Quay lại'],
				['/design-system?error=400', 'Quay lại'],
				['/design-system?error=400', 'Quay lại sửa'],
			] as const) {
				await page.goto('/weather');
				await expect(page.getByRole('heading', { name: 'Thời tiết 7 ngày' })).toBeVisible();
				await page.evaluate((href) => location.assign(href), url);
				await page.getByRole('button', { name: button, exact: true }).click();
				await expect(page).toHaveURL(/\/weather$/);
				await expect(page.getByRole('heading', { name: 'Thời tiết 7 ngày' })).toBeVisible();
			}
		});
	}

	test('mở thẳng trang lỗi thì nút quay lại về Trang chủ', async ({ page }) => {
		await page.goto('/khong-ton-tai');
		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});

	test('500 có mưa rơi, không có nút quay lại và Thử lại tải lại trang', async ({ page }) => {
		await page.goto('/design-system?error=500');
		const drop = page.getByTestId('rain').locator('path').first();
		const top = () => drop.evaluate((path) => path.getBoundingClientRect().top);
		const before = await top();
		await expect.poll(top).not.toBe(before);
		await expect(page.getByRole('button', { name: 'Quay lại' })).toHaveCount(0);

		const reloaded = page.waitForEvent('load');
		await page.getByRole('button', { name: 'Thử lại' }).click();
		await reloaded;
		await expect(
			page.getByRole('heading', { level: 1, name: 'NomoGreen đang gặp trục trặc' }),
		).toBeVisible();

		await page.emulateMedia({ reducedMotion: 'reduce' });
		expect(await drop.evaluate((path) => getComputedStyle(path).animationPlayState)).toBe('paused');
	});
});
