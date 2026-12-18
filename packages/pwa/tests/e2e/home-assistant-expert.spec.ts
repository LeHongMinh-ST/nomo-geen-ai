import { expect, test } from './fixtures';
import { isApiResponse } from './helpers';

test.describe('Home 3 khu vực, điều hướng 3 mục, AI entry và chuyên gia', () => {
	test('bottom nav 3 mục, AI entry và liên kết phụ trên Home', async ({ page }) => {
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

		await expect(page.getByRole('link', { name: 'Chuyên gia' })).toHaveAttribute('href', '/expert');
		await expect(page.getByRole('link', { name: 'Cộng đồng' })).toHaveAttribute(
			'href',
			'/community',
		);

		const newsSummary = page.locator('summary', { hasText: 'Tin tức nhà nông' });
		await expect(newsSummary).toBeVisible();
		await expect(page.locator('#tin-tuc')).toBeHidden();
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

	test('liên kết phụ Chuyên gia mở /expert và gửi câu hỏi', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('link', { name: 'Chuyên gia' }).click();

		await expect(page).toHaveURL(/\/expert$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hỏi đáp chuyên gia' })).toBeVisible();
		const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
		await expect(nav.getByRole('button')).toHaveText(['Trang chủ', 'AI', 'Cá nhân']);
		await expect(page.getByRole('link', { name: 'Gọi KS. Trần Hòa' })).toHaveAttribute(
			'href',
			'tel:1900000126',
		);
		await expect(page.getByRole('heading', { name: 'Chuyên gia đang trực' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Câu hỏi của tôi' })).toBeVisible();
		await expect(page.getByText('Gà ta 3 tháng đi phân sáp lẫn máu')).toBeVisible();

		await page.getByRole('button', { name: 'Xem hết' }).click();
		await expect(page.getByText('Rau cải ngọt bị sâu tơ')).toBeVisible();

		await page
			.getByRole('textbox', { name: 'Câu hỏi gửi chuyên gia' })
			.fill('Cà chua bị vàng mép lá thì xử lý sao ạ?');
		await page.getByRole('button', { name: 'Gửi câu hỏi' }).click();
		await expect(page.getByText('Đã gửi câu hỏi đến chuyên gia.')).toBeVisible();
		await expect(page.getByText('Cà chua bị vàng mép lá thì xử lý sao ạ?')).toBeVisible();
		await expect(page.getByText('Chờ trả lời')).toBeVisible();

		await page
			.getByRole('textbox', { name: 'Câu hỏi gửi chuyên gia' })
			.fill('Cải ngọt cần cách ly bao lâu?');
		await page.getByRole('button', { name: 'Nói' }).click();
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
	});
});
