import { expect, test } from '../fixtures';

test.describe('Thông báo và header sticky', () => {
	test('Thông báo mở từ Home, đổi tab và quay lại', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('button', { name: /Thông báo/ }).click();

		await expect(page).toHaveURL(/\/notifications$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Thông báo' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Mới nhất' })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.getByRole('tab', { name: /Thời tiết/ }).click();
		await expect(page.getByRole('tab', { name: /Thời tiết/ })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await page.getByRole('tab', { name: /Nhắc việc/ }).click();
		await expect(page.getByRole('tab', { name: /Nhắc việc/ })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await page.getByRole('tab', { name: 'Mới nhất' }).click();
		await expect(page.getByRole('tab', { name: 'Mới nhất' })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();
	});

	test('chuyển tab thông báo có hiệu ứng lướt', async ({ page }) => {
		await page.goto('/notifications');

		await page.getByRole('tab', { name: /Thời tiết/ }).click();
		await expect(page.getByRole('tabpanel').locator(':scope > div')).toHaveClass(
			/animate-tab-in-next/,
		);

		await page.getByRole('tab', { name: 'Mới nhất' }).click();
		await expect(page.getByRole('tabpanel').locator(':scope > div')).toHaveClass(
			/animate-tab-in-prev/,
		);
	});

	test('nút cài đặt mở trang cài đặt thông báo', async ({ page }) => {
		await page.goto('/notifications');
		await page.getByRole('button', { name: 'Cài đặt thông báo' }).click();
		await expect(page).toHaveURL(/\/profile\/settings$/);
		await expect(page.getByRole('heading', { name: 'Cài đặt thông báo' })).toBeVisible();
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
		await expect(page).toHaveURL(/\/farm$/);
	});
});
