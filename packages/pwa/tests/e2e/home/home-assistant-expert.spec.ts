import { expect, test } from '../fixtures';
import { isApiResponse } from '../helpers';

test.describe('Home AI-first, điều hướng 3 mục và AI entry', () => {
	test('Home hiển thị 3 khu vực thật, bottom nav 3 mục và không có mock/ngoài phạm vi', async ({
		page,
	}) => {
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		const careResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/care/today', 'GET'),
		);
		await page.goto('/home');
		expect((await weatherResponse).ok()).toBe(true);
		expect((await careResponse).ok()).toBe(true);
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();
		await expect(page.getByText(/°C/).first()).toBeVisible();

		await expect(page.getByRole('region', { name: 'Thời tiết hôm nay' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Nhắc chăm sóc' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Hỏi đáp AI' })).toBeVisible();

		await expect(page.getByRole('button', { name: 'Trang chủ' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hỏi AI', exact: true }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect(page.getByText('Trồng trọt', { exact: true })).toBeVisible();
		await expect(page.getByText('Chăn nuôi', { exact: true })).toBeVisible();
		await expect(page.getByText('Thủy sản', { exact: true })).toBeVisible();
		await expect(page.locator('img[src*="mock/scan"]')).toHaveCount(0);
		await expect(page.getByText('Quét sâu bệnh', { exact: true })).toHaveCount(0);

		await expect(
			page.locator('a[href="/expert"], a[href="/community"], a[href^="/setup"]'),
		).toHaveCount(0);
		await expect(page.getByText('Tin tức nhà nông')).toHaveCount(0);
	});

	test('Home entry: Hỏi AI mở /voice, Xem 7 ngày mở /weather, Hồ sơ sản xuất mở /farm', async ({
		page,
	}) => {
		await page.goto('/home');
		await page.getByRole('button', { name: 'Hỏi AI', exact: true }).first().click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await expect(page.getByRole('button', { name: 'Bắt đầu nói' }).first()).toBeVisible();

		await page.goto('/home');
		const weatherPageResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.getByRole('button', { name: 'Xem 7 ngày ›' }).click();
		await expect(page).toHaveURL(/\/weather$/);
		await expect(page).toHaveTitle('NomoGreen AI - Thời tiết 7 ngày');
		await expect(page.getByRole('heading', { name: 'Thời tiết 7 ngày' })).toBeVisible();
		const weatherPagePayload = await (await weatherPageResponse).json();
		const temperature = weatherPagePayload.snapshot?.current?.temperature_2m;
		if (typeof temperature === 'number') {
			const label = `${Number.isInteger(temperature) ? temperature : temperature.toFixed(1)}°C`;
			await expect(page.getByText(label, { exact: true })).toBeVisible();
		}
		const forecastDays = weatherPagePayload.snapshot?.daily?.length ?? 0;
		if (forecastDays > 0) {
			await expect(page.locator('.ng-w-row')).toHaveCount(Math.min(forecastDays, 7));
		} else {
			await expect(page.getByText('Chưa có dự báo 7 ngày.')).toBeVisible();
		}
		await expect(page.getByText(/Dự báo/).last()).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: 'Hồ sơ sản xuất' }).click();
		await expect(page).toHaveURL(/\/farm$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
	});

	test('AI entry nhập câu hỏi, mic, quét ảnh theo lĩnh vực và lịch sử dùng route canonical', async ({
		page,
	}) => {
		await page.goto('/home');
		const ai = page.getByRole('region', { name: 'Hỏi đáp AI' });

		await ai.getByRole('button', { name: 'Chăn nuôi', exact: true }).click();
		await expect(ai.getByRole('button', { name: 'Chăn nuôi', exact: true })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await ai
			.getByRole('textbox', { name: /Nhập câu hỏi cho NomoGreen/ })
			.fill('Gà ủ rũ, đi phân trắng?');
		await ai.getByRole('button', { name: 'Gửi câu hỏi' }).click();
		await expect(page).toHaveURL(/\/voice\?q=.*field=livestock/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');

		await page.goto('/home');
		await page
			.getByRole('region', { name: 'Hỏi đáp AI' })
			.getByRole('button', { name: 'Chăn nuôi', exact: true })
			.click();
		await page.getByRole('button', { name: 'Quét ảnh' }).click();
		await expect(page).toHaveURL(/\/diagnosis\?field=livestock$/);
		await expect(page.getByRole('heading', { name: 'Chụp ảnh vật nuôi' })).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: 'Lịch sử chẩn đoán' }).click();
		await expect(page).toHaveURL(/\/diagnosis\?view=history/);
		await expect(page.getByRole('button', { name: 'Tất cả' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Chăn nuôi' })).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: 'Lịch sử hỏi đáp' }).click();
		await expect(page).toHaveURL(/\/voice\?history=1/);
	});

	test('route cũ /capture và /history dùng luồng chẩn đoán thật, không còn mock', async ({
		page,
	}) => {
		await page.goto('/capture?field=crop');
		await expect(page).toHaveURL(/\/diagnosis\?field=crop$/);
		await expect(page.getByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeVisible();
		await expect(page.getByText('Quét sâu bệnh', { exact: true })).toHaveCount(0);

		await page.goto('/history');
		await expect(page).toHaveURL(/\/diagnosis\?view=history$/);
		await expect(page.getByRole('button', { name: 'Tất cả' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Lịch sử' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByText('Lịch sử quét')).toHaveCount(0);
		await expect(page.getByText('Chưa có lượt chẩn đoán nào')).toBeVisible();
	});
});
