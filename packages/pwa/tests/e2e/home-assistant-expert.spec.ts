import { expect, test } from '@playwright/test';

test.describe('Home assistant, bottom navigation and expert contact', () => {
	test('bottom nav dùng nhãn mới và mở Trợ lý AI bottom sheet', async ({ page }) => {
		await page.goto('/home');

		const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
		await expect(nav.getByRole('button')).toHaveText([
			'Trang chủ',
			'Chuyên gia',
			'Trợ lý AI',
			'Cộng đồng',
			'Cá nhân',
		]);
		await expect(nav.getByRole('button', { name: 'Chuyên gia' })).toBeVisible();
		await expect(page.locator('button[aria-label="Trợ lý AI"]')).toBeVisible();

		await expect(page.getByRole('button', { name: 'Mở Hỏi NomoGreen' })).toBeVisible();
		await expect(page.getByText('Hỏi về cây trồng, vật nuôi')).toBeVisible();
		await expect(page.getByRole('link', { name: 'Nói', exact: true })).toBeVisible();

		await page.locator('button[aria-label="Trợ lý AI"]').click();
		const sheet = page.getByRole('dialog');
		await expect(sheet).toBeVisible();
		await expect(sheet.getByRole('heading', { name: 'Trợ lý NomoGreen' })).toBeVisible();
		await expect(sheet.getByText('Có cần giúp việc gì hôm nay?')).toBeVisible();
		await expect(sheet.getByRole('button', { name: /Hỏi AI/ })).toBeVisible();
		await expect(sheet.getByRole('button', { name: /Chụp/ })).toBeVisible();
		await expect(sheet.getByRole('button', { name: /Đọc nhãn/ })).toHaveCount(0);
		await expect(sheet.getByRole('button', { name: /Kiểm tra trước/ })).toHaveCount(0);
		await expect(sheet.getByRole('heading', { name: 'Hỏi gần đây' })).toBeVisible();
		await expect(sheet.getByRole('button', { name: /Gà đi phân/ })).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
	});

	test('Hỏi AI, câu hỏi gần đây và Chụp chẩn đoán hoạt động từ sheet', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('button', { name: 'Mở Hỏi NomoGreen' }).click();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: /Hỏi AI/ })
			.click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: 'Mở Hỏi NomoGreen' }).click();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: /Gà đi phân/ })
			.click();
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page.getByText(/Gà đi phân lẫn màu/).first()).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: 'Mở Hỏi NomoGreen' }).click();
		await page.getByRole('dialog').getByRole('button', { name: /Chụp/ }).click();
		await expect(page.getByRole('dialog')).toBeHidden();
		await expect(page.getByText(/Chụp ảnh sẽ sớm hoạt động/)).toBeVisible();
	});

	test('Hỏi đáp chuyên gia cho gọi chuyên gia và gửi câu hỏi mới', async ({ page }) => {
		await page.goto('/home');
		await page
			.getByRole('navigation', { name: 'Điều hướng chính' })
			.getByRole('button', { name: 'Chuyên gia' })
			.click();

		await expect(page).toHaveURL(/\/expert$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hỏi đáp chuyên gia' })).toBeVisible();
		await expect(page.getByText('Kỹ sư, bác sĩ thú y trả lời trong ngày')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Chuyên gia' })).toHaveAttribute(
			'aria-current',
			'page',
		);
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
