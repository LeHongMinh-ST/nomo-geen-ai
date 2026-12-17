import { expect, test } from '@playwright/test';

test.describe('Cộng đồng, Thông báo và header sticky', () => {
	test('Cộng đồng lọc bài viết, đăng bài mới và chuyển tab Tin tức', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 520 });
		await page.goto('/home');
		await page
			.getByRole('navigation', { name: 'Điều hướng chính' })
			.getByRole('button', { name: 'Cộng đồng' })
			.click();

		await expect(page).toHaveURL(/\/community$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Cộng đồng' })).toBeVisible();
		await expect(page.getByText('Bà con chia sẻ kinh nghiệm, tin mới nhà nông')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Cộng đồng' })).toHaveAttribute(
			'aria-current',
			'page',
		);
		await expect(page.getByRole('tab', { name: 'Diễn đàn' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByText('Bắp cải nhà tôi bị sâu tơ nhiều')).toBeVisible();
		await expect(page.getByRole('img', { name: 'Ảnh luống bắp cải' })).toBeVisible();

		await page.getByRole('button', { name: 'Chăn nuôi', exact: true }).click();
		await expect(page.getByText('Lợn con 10 ngày tuổi bị tiêu chảy vàng')).toBeVisible();
		await expect(page.getByText('Bắp cải nhà tôi bị sâu tơ nhiều')).toHaveCount(0);

		await page.getByRole('button', { name: 'Tất cả', exact: true }).click();
		await expect(page.getByText('Bắp cải nhà tôi bị sâu tơ nhiều')).toBeVisible();

		await page.getByRole('button', { name: 'Viết bài chia sẻ' }).click();
		const sheet = page.getByRole('dialog');
		await expect(sheet.getByRole('heading', { name: 'Chia sẻ với cộng đồng' })).toBeVisible();
		await sheet
			.getByRole('textbox', { name: 'Nội dung bài chia sẻ' })
			.fill('Luống cải nhà tôi vừa bén rễ, nên tưới bao nhiêu nước?');
		await sheet.getByRole('button', { name: 'Đăng bài' }).click();
		await expect(sheet).toBeHidden();
		await expect(page.getByText('Đã đăng bài chia sẻ.')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Cô Lan' })).toBeVisible();
		await expect(page.getByText('Luống cải nhà tôi vừa bén rễ')).toBeVisible();

		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		await expect(page.getByRole('heading', { level: 1, name: 'Cộng đồng' })).toBeInViewport();

		await page.getByRole('tab', { name: 'Tin tức' }).click();
		await expect(page.getByRole('tab', { name: 'Tin tức' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByText('Giá bắp cải chợ Đông Anh tăng trước Tết')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Viết bài chia sẻ' })).toHaveCount(0);
	});

	test('Thông báo lọc tab, đánh dấu đã đọc, xóa tất cả và quay lại', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('button', { name: /Thông báo/ }).click();

		await expect(page).toHaveURL(/\/notifications$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Thông báo' })).toBeVisible();
		await expect(page.getByRole('button', { name: /Chiều mai mưa lớn \(80%\)/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /BS\. Lê Nam đã trả lời/ })).toBeVisible();
		await expect(page.getByRole('tab').filter({ hasText: 'chưa đọc' })).toHaveCount(2);

		await page.getByRole('tab', { name: /Thời tiết/ }).click();
		await expect(page.getByRole('button', { name: /Chiều mai mưa lớn \(80%\)/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /BS\. Lê Nam đã trả lời/ })).toHaveCount(0);

		await page.getByRole('tab', { name: /Hỏi đáp/ }).click();
		await expect(page.getByRole('button', { name: /BS\. Lê Nam đã trả lời/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /Chiều mai mưa lớn \(80%\)/ })).toHaveCount(0);

		await page.getByRole('tab', { name: 'Mới nhất' }).click();
		await page.getByRole('button', { name: 'Đánh dấu đã đọc' }).click();
		await expect(page.getByRole('tab').filter({ hasText: 'chưa đọc' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Đánh dấu đã đọc' })).toBeDisabled();

		await page.getByRole('button', { name: 'Xóa tất cả' }).click();
		await expect(page.getByText('Chưa có thông báo')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Xóa tất cả' })).toBeDisabled();

		await page.reload();
		await expect(page.getByRole('button', { name: /Chiều mai mưa lớn \(80%\)/ })).toBeVisible();
		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();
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
