import { expect, test } from './fixtures';
import { isApiResponse } from './helpers';

test.describe('Home 3 khu vực, điều hướng 3 mục và AI entry', () => {
	test('bottom nav 3 mục và AI entry trên Home, không lối tới expert/community/news', async ({
		page,
	}) => {
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		expect((await weatherResponse).ok()).toBe(true);
		await expect(page.getByText(/°C/).first()).toBeVisible();

		const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
		await expect(nav.getByRole('button')).toHaveText(['Trang chủ', 'AI', 'Cá nhân']);
		await expect(nav.getByRole('button', { name: 'AI' })).toHaveAttribute('aria-label', 'AI');
		await expect(nav.getByRole('button', { name: 'Trang chủ' })).toHaveAttribute(
			'aria-current',
			'page',
		);

		await expect(page.getByRole('heading', { name: 'Hỏi NomoGreen AI' })).toBeVisible();
		await expect(page.getByRole('textbox', { name: 'Nhập câu hỏi cho NomoGreen' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Gửi câu hỏi' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Nói', exact: true })).toHaveAttribute(
			'href',
			'/voice',
		);
		await expect(page.getByRole('link', { name: 'Chụp ảnh', exact: true })).toHaveAttribute(
			'href',
			'/diagnosis',
		);
		await expect(page.getByRole('link', { name: 'Trung tâm AI' })).toHaveAttribute('href', '/ai');
		await expect(page.getByRole('link', { name: 'Lịch sử hỏi đáp' })).toHaveAttribute(
			'href',
			'/ai',
		);

		await expect(
			page.locator('a[href="/expert"], a[href="/community"], a[href^="/setup"]'),
		).toHaveCount(0);
		await expect(page.getByText('Tin tức nhà nông')).toHaveCount(0);
	});

	test('AI entry: gõ câu hỏi mở /ai, mic mở /voice, ảnh mở /diagnosis', async ({ page }) => {
		await page.goto('/home');
		await page
			.getByRole('textbox', { name: 'Nhập câu hỏi cho NomoGreen' })
			.fill('Cải ngọt bị sâu tơ xử lý sao?');
		await page.getByRole('button', { name: 'Gửi câu hỏi' }).click();
		await expect(page).toHaveURL(/\/ai\?q=/);

		await page.goto('/home');
		await page.getByRole('link', { name: 'Nói', exact: true }).click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();

		await page.goto('/home');
		await page.getByRole('link', { name: 'Chụp ảnh', exact: true }).click();
		await expect(page).toHaveURL(/\/diagnosis$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Chẩn đoán ảnh' })).toBeVisible();

		await page.goto('/home');
		await page.getByRole('link', { name: 'Trung tâm AI' }).click();
		await expect(page).toHaveURL(/\/ai$/);
	});
});
