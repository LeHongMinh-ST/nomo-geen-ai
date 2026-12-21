import { expect, test } from '../fixtures';
import { isApiResponse } from '../helpers';

test.describe('Home 3 khu vực, điều hướng và AI entry', () => {
	test('Home hiển thị dữ liệu thật, 3 khu vực, bottom nav mới và không còn mock scan/AI cũ', async ({
		page,
	}) => {
		const weatherResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/weather/current', 'GET'),
		);
		await page.goto('/home');
		expect((await weatherResponse).ok()).toBe(true);

		await expect(page.getByText(/°C/).first()).toBeVisible();
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();

		const weatherSection = page.getByRole('region', { name: 'Thời tiết hôm nay' });
		await expect(weatherSection).toBeVisible();
		await expect(weatherSection.getByRole('link', { name: 'Xem 7 ngày' })).toHaveAttribute(
			'href',
			'/weather',
		);
		await expect(page.getByRole('region', { name: 'Nhắc chăm sóc' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Hỏi NomoGreen AI' })).toBeVisible();

		await expect(page.getByRole('button', { name: 'Trang chủ' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hỏi AI', exact: true }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hồ sơ sản xuất' })).toBeVisible();

		await expect(page.getByText('Quét sâu bệnh', { exact: true })).toHaveCount(0);
		await expect(page.locator('img[src*="/mock/"], img[src*="scan-"]')).toHaveCount(0);
		await expect(page.getByText('Tin tức nhà nông')).toHaveCount(0);
		await expect(
			page.locator('a[href="/expert"], a[href="/community"], a[href^="/setup"], a[href="/ai"]'),
		).toHaveCount(0);
	});

	test('Home entry: Hỏi AI mở /voice, Xem 7 ngày mở /weather, avatar mở hub, Hồ sơ sản xuất mở /farm', async ({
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
		await page.getByRole('link', { name: 'Xem 7 ngày' }).click();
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
		await page.getByRole('button', { name: 'Quay lại' }).click();
		await expect(page).toHaveURL(/\/home$/);

		await page.getByRole('link', { name: 'Hồ sơ cá nhân' }).click();
		await expect(page).toHaveURL(/\/profile$/);
		await expect(page.getByRole('link', { name: 'Hồ sơ sản xuất' })).toHaveAttribute(
			'href',
			'/farm',
		);
		await expect(page.getByRole('link', { name: 'Thông tin cá nhân' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Lịch sử hỏi đáp' })).toHaveAttribute(
			'href',
			'/voice?history=1',
		);
		await page.getByRole('button', { name: 'Hồ sơ sản xuất' }).click();
		await expect(page).toHaveURL(/\/farm$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Hồ sơ sản xuất' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hồ sơ sản xuất' })).toHaveAttribute(
			'aria-current',
			'page',
		);
	});

	test('AI entry: 3 lĩnh vực, gửi câu hỏi, mic, quét ảnh và lịch sử canonical', async ({
		page,
	}) => {
		await page.goto('/home');
		const aiSection = page.getByRole('region', { name: 'Hỏi NomoGreen AI' });
		await expect(
			aiSection.getByRole('textbox', { name: 'Nhập câu hỏi cho NomoGreen' }),
		).toBeVisible();
		await expect(aiSection.getByRole('button', { name: 'Trồng trọt' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await expect(aiSection.getByRole('button', { name: 'Chăn nuôi' })).toBeVisible();
		await expect(aiSection.getByRole('button', { name: 'Thủy sản' })).toBeVisible();

		await aiSection.getByRole('button', { name: 'Chăn nuôi' }).click();
		await expect(aiSection.getByRole('link', { name: 'Quét ảnh' })).toHaveAttribute(
			'href',
			'/diagnosis?field=livestock',
		);
		await aiSection.getByRole('link', { name: 'Quét ảnh' }).click();
		await expect(page).toHaveURL(/\/diagnosis\?field=livestock$/);
		await expect(page.getByRole('heading', { name: 'Chụp ảnh vật nuôi' })).toBeVisible();
		await expect(page.getByText('Chăn nuôi', { exact: true })).toBeVisible();

		await page.goto('/home');
		await page.getByRole('link', { name: 'Nói', exact: true }).click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');

		await page.goto('/home');
		await page.getByRole('button', { name: 'Chăn nuôi' }).click();
		await page
			.getByRole('textbox', { name: 'Nhập câu hỏi cho NomoGreen' })
			.fill('Gà ủ rũ, đi phân trắng?');
		await page.getByRole('button', { name: 'Gửi câu hỏi' }).click();
		await expect(page).toHaveURL(
			(url) =>
				url.pathname === '/voice' &&
				url.searchParams.get('q') === 'Gà ủ rũ, đi phân trắng?' &&
				url.searchParams.get('field') === 'livestock',
		);
		await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');

		await page.goto('/home');
		await page.getByRole('link', { name: 'Lịch sử hỏi đáp' }).click();
		await expect(page).toHaveURL(/\/voice\?history=1$/);
		await expect(page.getByRole('heading', { name: 'Lịch sử hội thoại' })).toBeVisible();

		await page.goto('/home');
		await page.getByRole('link', { name: 'Lịch sử quét' }).click();
		await expect(page).toHaveURL(/\/diagnosis\?view=history$/);
		await expect(page.getByRole('tab', { name: 'Lịch sử' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByText('Chưa có lượt chẩn đoán nào')).toBeVisible();
	});

	test('route cũ /history, /capture, /voice?capture=1 chuyển hướng canonical /diagnosis', async ({
		page,
	}) => {
		await page.goto('/history');
		await expect(page).toHaveURL(/\/diagnosis\?view=history$/);
		await expect(page.getByRole('tab', { name: 'Lịch sử' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByText('Chưa có lượt chẩn đoán nào')).toBeVisible();
		await expect(page.getByText('Lịch sử quét')).toHaveCount(0);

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
