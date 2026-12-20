import { expect, test } from '../fixtures';
import { isApiResponse } from '../helpers';

test.describe('Home, điều hướng 3 mục và AI entry', () => {
	test('Home hiển thị dữ liệu thật, bottom nav 3 mục và không lối tới expert/community/news', async ({
		page,
	}) => {
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		expect((await weatherResponse).ok()).toBe(true);
		await expect(page.getByText(/°C/).first()).toBeVisible();
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();

		await expect(page.getByRole('button', { name: 'Trang chủ' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hỏi AI', exact: true }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hồ sơ vườn' })).toBeVisible();
		await expect(page.getByText('Thời tiết', { exact: true })).toBeVisible();
		await expect(page.getByText('Quét sâu bệnh', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hỏi AI ›' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Xem 7 ngày ›' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Lịch sử ›' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Chụp ảnh', exact: true })).toBeVisible();

		await expect(
			page.locator('a[href="/expert"], a[href="/community"], a[href^="/setup"]'),
		).toHaveCount(0);
		await expect(page.getByText('Tin tức nhà nông')).toHaveCount(0);
	});

	test('Home entry: Hỏi AI mở /voice, Xem 7 ngày mở /weather, Hồ sơ vườn mở /profile', async ({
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
		await page.getByRole('button', { name: 'Hồ sơ vườn' }).click();
		await expect(page).toHaveURL(/\/profile$/);
		await expect(page.getByText('Khu vườn của bạn')).toBeVisible();
	});

	test('Quét sâu bệnh: Chụp ảnh mở /capture, Lịch sử mở /history', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
		await expect(page).toHaveURL(/\/capture\?field=crop$/);
		await expect(page.getByRole('heading', { name: 'Quét sâu bệnh' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Trồng trọt' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(
			page.getByText('Chụp cả mặt trên và mặt dưới lá, tránh ngược sáng.'),
		).toBeVisible();

		await page.getByRole('tab', { name: 'Chăn nuôi' }).click();
		await expect(page.getByText('Chụp toàn thân con vật, tránh ngược sáng.')).toBeVisible();
		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByText('Đang phân tích đàn gà')).toBeVisible();

		await page.getByRole('button', { name: 'Lịch sử ›' }).click();
		await expect(page).toHaveURL(/\/history$/);
		await expect(page.getByRole('heading', { name: 'Lịch sử quét' })).toBeVisible();
		await expect(page.getByRole('button', { name: /Đốm vàng lá cải/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /Cá koi có đốm trắng/ })).toBeVisible();

		await page.getByRole('tab', { name: 'Chăn nuôi' }).click();
		await expect(page.getByRole('button', { name: /Đàn gà khoẻ mạnh/ })).toBeVisible();
		await expect(page.getByRole('button', { name: /Đốm vàng lá cải/ })).toHaveCount(0);

		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});
});
