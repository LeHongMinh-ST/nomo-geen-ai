import { expect, test } from '@playwright/test';

test.describe('Hội thoại 0-text', () => {
	test('câu nói → hỏi thiếu → thẻ xác nhận → lưu', async ({ page }) => {
		await page.goto('/design-system');
		const demo = page.getByRole('region', { name: 'Hội thoại 0-text mẫu' });
		await demo.scrollIntoViewIfNeeded();

		await demo.getByRole('button', { name: 'Bắt đầu câu nói mẫu' }).click();
		await expect(demo.getByText('Hôm nay tôi vừa trồng 1 luống rau cải')).toBeVisible();
		await expect(demo.getByText('Đã nhận diện giọng nói', { exact: true })).toBeVisible();
		await expect(demo.getByText('Loại cải nào ạ?')).toBeVisible();
		await expect(demo.getByRole('button', { name: 'Cải ngọt' })).toBeVisible();

		await demo.getByRole('button', { name: 'Cải ngọt' }).click();
		await expect(demo.getByRole('heading', { name: 'Mình sẽ lưu' })).toBeVisible();
		await expect(demo.getByText(/~15\/12\/2026|17\/12\/2026/)).toBeVisible();
		await expect(demo.getByText('Đã lưu', { exact: true })).toHaveCount(0);

		await demo.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(demo.getByText('Đã lưu', { exact: true })).toBeVisible();
		await expect(demo.getByRole('button', { name: 'Hoàn tác' })).toBeVisible();
	});
});
