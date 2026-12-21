import { expect, test } from '../fixtures';

test.describe('Thông báo và header sticky', () => {
	test('Thông báo mở từ Home, đổi tab và quay lại', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('button', { name: /Thông báo/ }).click();

		await expect(page).toHaveURL(/\/notifications$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Thông báo' })).toBeVisible();
		await expect(page.getByRole('tab', { name: /Tất cả/ })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.getByRole('tab', { name: /Thời tiết/ }).click();
		await expect(page.getByRole('tab', { name: /Thời tiết/ })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await page.getByRole('tab', { name: /Hỏi đáp/ }).click();
		await expect(page.getByRole('tab', { name: /Hỏi đáp/ })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await page.getByRole('tab', { name: 'Tất cả' }).click();
		await expect(page.getByRole('tab', { name: /Tất cả/ })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi (sáng|chiều|tối)/ }),
		).toBeVisible();
	});

	test('chuyển tab thông báo có hiệu ứng lướt', async ({ page }) => {
		await page.goto('/notifications');
		const indicator = page.locator('[role=tablist] .tab-indicator');
		const initialIndicator = await indicator.evaluate((el) => el.style.transform);

		await page.getByRole('tab', { name: /Thời tiết/ }).click();
		await expect(page.getByRole('tabpanel').locator(':scope > div')).toHaveClass(
			/animate-tab-in-next/,
		);
		await expect
			.poll(() => indicator.evaluate((el) => el.style.transform))
			.not.toBe(initialIndicator);

		await page.getByRole('tab', { name: 'Tất cả' }).click();
		await expect(page.getByRole('tabpanel').locator(':scope > div')).toHaveClass(
			/animate-tab-in-prev/,
		);
	});

	test('header sticky giữ nút quay lại luôn thao tác được khi cuộn', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 520 });
		await page.goto('/notifications');
		await expect(page.getByRole('heading', { level: 1, name: 'Thông báo' })).toBeVisible();
		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		await expect(page.getByRole('button', { name: 'Quay lại' })).toBeInViewport();
		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);

		await page.setViewportSize({ width: 390, height: 420 });
		await page.goto('/profile/info');
		await expect(page.getByRole('heading', { level: 1, name: 'Thông tin cá nhân' })).toBeVisible();
		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		await expect(page.getByRole('button', { name: 'Quay lại' })).toBeInViewport();
		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/profile$/);
	});
});
