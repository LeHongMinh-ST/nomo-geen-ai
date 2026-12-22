import { expect, test } from '../fixtures';
import { isApiResponse } from '../helpers';

test.describe('Home giao diện cũ, điều hướng và ai entry', () => {
	test('Home hiển thị thời tiết thật, khối quét sâu bệnh và bottom nav cũ', async ({ page }) => {
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		expect((await weatherResponse).ok()).toBe(true);
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();
		await expect(page.getByText(/°C/).first()).toBeVisible();
		await expect(page.getByText('Thời tiết', { exact: true })).toBeVisible();
		await expect(page.getByText('Quét sâu bệnh', { exact: true })).toBeVisible();

		await expect(page.getByRole('button', { name: 'Trang chủ' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hỏi AI', exact: true }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hồ sơ vườn' })).toBeVisible();
		await expect(page.getByText('Nhắc chăm sóc', { exact: true })).toHaveCount(0);
		await expect(page.getByText('Hỏi đáp AI', { exact: true })).toHaveCount(0);

		await expect(
			page.locator('a[href="/expert"], a[href="/community"], a[href^="/setup"]'),
		).toHaveCount(0);
		await expect(page.getByText('Tin tức nhà nông')).toHaveCount(0);
	});

	test('Home: Hỏi AI mở /voice, Xem 7 ngày mở /weather, Hồ sơ vườn mở /farm', async ({ page }) => {
		const initialWeatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		const weatherPagePayload = await (await initialWeatherResponse).json();
		await page.getByRole('button', { name: 'Hỏi AI', exact: true }).first().click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
		await expect(page.getByRole('button', { name: 'Bắt đầu nói' }).first()).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: 'Xem 7 ngày' }).click();
		await expect(page).toHaveURL(/\/weather$/);
		await expect(page).toHaveTitle('NomoGreen AI - Thời tiết 7 ngày');
		await expect(page.getByRole('heading', { name: 'Thời tiết 7 ngày' })).toBeVisible();
		const temperature = weatherPagePayload.snapshot?.current?.temperature_2m;
		if (typeof temperature === 'number') {
			const label = `${Number.isInteger(temperature) ? temperature : temperature.toFixed(1)}°C`;
			await expect(page.getByText(label, { exact: true })).toBeVisible();
		}
		const forecastDays = weatherPagePayload.snapshot?.daily?.length ?? 0;
		if (forecastDays > 0) {
			await expect(page.getByTestId('forecast-day')).toHaveCount(Math.min(forecastDays, 7));
		} else {
			await expect(page.getByText('Chưa có dự báo 7 ngày.')).toBeVisible();
		}
		await expect(page.getByText(/theo dự báo/)).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: 'Hồ sơ vườn' }).click();
		await expect(page).toHaveURL(/\/farm$/);
		await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
	});

	test('Home mở quét sâu bệnh theo lĩnh vực và lịch sử theo giao diện cũ', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('button', { name: 'Chụp ảnh' }).click();
		await expect(page).toHaveURL(/\/capture\?field=crop$/);
		await expect(page.getByRole('heading', { name: 'Quét sâu bệnh' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Trồng trọt' })).toHaveAttribute(
			'aria-selected',
			'true',
		);

		await page.getByRole('tab', { name: 'Chăn nuôi' }).click();
		await expect(page.getByRole('tab', { name: 'Chăn nuôi' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByText('Chụp toàn thân con vật, tránh ngược sáng')).toBeVisible();
		await page.getByRole('button', { name: 'Chụp ảnh' }).click();
		await expect(page).toHaveURL(/\/voice\?capture=1&field=livestock$/);
		await expect(
			page.getByRole('dialog').getByRole('heading', { name: 'Chẩn đoán ảnh vật nuôi' }),
		).toBeVisible();

		await page.goto('/home');
		await page.getByRole('button', { name: /Lịch sử/ }).click();
		await expect(page).toHaveURL(/\/history$/);
		await expect(page.getByRole('heading', { name: 'Lịch sử quét' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Tất cả' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Trồng trọt' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Chăn nuôi' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Thuỷ sản' })).toBeVisible();
		await expect(page.getByText('Chưa có lượt quét')).toBeVisible();
	});

	test('/capture và /history vẫn dùng màn cũ, không chuyển sang giao diện mới', async ({
		page,
	}) => {
		await page.goto('/capture?field=crop');
		await expect(page).toHaveURL(/\/capture\?field=crop$/);
		await expect(page.getByRole('heading', { name: 'Quét sâu bệnh' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Chụp ảnh cây trồng' })).toHaveCount(0);

		await page.goto('/history');
		await expect(page).toHaveURL(/\/history$/);
		await expect(page.getByRole('heading', { name: 'Lịch sử quét' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Tất cả' })).toBeVisible();
	});
});
