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

	test('Quét sâu bệnh: Chụp ảnh mở /diagnosis, Lịch sử mở tab lịch sử thật và route cũ chuyển hướng canonical', async ({
		page,
	}) => {
		await page.goto('/home');
		await page.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();
		await expect(page).toHaveURL(/\/diagnosis\?field=crop$/);
		await expect(page.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Chẩn đoán' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(
			page.getByRole('region', { name: 'Đơn vị & loài (không bắt buộc)' }),
		).toBeVisible();

		await page.getByRole('tab', { name: 'Lịch sử' }).click();
		await expect(page).toHaveURL(/\/diagnosis\?.*view=history/);
		await expect(page.getByText('Chưa có lượt chẩn đoán nào')).toBeVisible();
		await expect(page.getByText('Lịch sử quét')).toHaveCount(0);

		await page.goto('/history');
		await expect(page).toHaveURL(/\/diagnosis\?view=history$/);
		await expect(page.getByRole('tab', { name: 'Lịch sử' })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.goto('/capture?field=livestock');
		await expect(page).toHaveURL(/\/diagnosis\?field=livestock$/);
		await expect(page.getByRole('heading', { name: 'Chụp ảnh vật nuôi' })).toBeVisible();
		await expect(page.getByText('Chăn nuôi', { exact: true })).toBeVisible();

		await page.goto('/voice?capture=1&field=crop');
		await expect(page).toHaveURL(/\/diagnosis\?.*capture=1/);
		await expect(page.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Chụp ảnh cây trồng' })).toBeVisible();
	});
});
