import { expect, test } from '@playwright/test';

test.describe('Camera, chẩn đoán & đọc nhãn', () => {
	test('chẩn đoán ảnh → xem lại ảnh → phân tích → kết quả IPM', async ({ page }) => {
		await page.goto('/design-system');
		const demo = page.getByRole('region', { name: 'Chẩn đoán ảnh mẫu' });
		await demo.scrollIntoViewIfNeeded();

		await demo.getByRole('button', { name: 'Bắt đầu chụp ảnh mẫu' }).click();
		await expect(demo.getByText('Chụp ảnh chẩn đoán')).toBeVisible();
		await demo.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();

		await expect(demo.getByText('Ảnh đạt yêu cầu').first()).toBeVisible();
		await demo.getByRole('button', { name: 'Dùng ảnh này' }).click();

		await expect(demo.getByRole('heading', { name: 'Đang phân tích ảnh' })).toBeVisible();
		await demo.getByRole('button', { name: 'Xem kết quả mẫu' }).click();

		await expect(demo.getByText('Sâu tơ')).toBeVisible();
		await expect(demo.getByText('Plutella xylostella')).toBeVisible();
		await expect(demo.getByText('Tin cậy 86%')).toBeVisible();
		await expect(demo.getByText('Đốm vòng')).toBeVisible();
		await expect(demo.getByText('Canh tác / thủ công')).toBeVisible();
		await expect(demo.getByText('Sinh học', { exact: true })).toBeVisible();
		await expect(demo.getByText('Hóa học (nếu cần)')).toBeVisible();
		await expect(demo.getByText(/Kết quả từ AI mang tính tham khảo/)).toBeVisible();

		const bodyText = await demo.innerText();
		expect(bodyText.indexOf('Canh tác / thủ công')).toBeLessThan(bodyText.indexOf('Sinh học'));
		expect(bodyText.indexOf('Sinh học')).toBeLessThan(bodyText.indexOf('Hóa học (nếu cần)'));

		await demo.getByRole('button', { name: 'Lưu vào nhật ký' }).click();
		await expect(demo.getByText('Đã ghi kết quả vào nhật ký').first()).toBeVisible();
		await demo.getByRole('button', { name: 'Kiểm tra trước khi phun' }).click();
		await expect(demo.getByText(/Kết luận A\/B\/C do Rule Engine/)).toBeVisible();
	});

	test('đọc nhãn → sửa tay → nhãn không đọc rõ tối đa mức B, không kết luận An toàn', async ({
		page,
	}) => {
		await page.goto('/design-system');
		const demo = page.getByRole('region', { name: 'Đọc nhãn vật tư mẫu' });
		await demo.scrollIntoViewIfNeeded();

		await demo.getByRole('button', { name: 'Bắt đầu chụp nhãn mẫu' }).click();
		await expect(demo.getByText('Chụp nhãn vật tư')).toBeVisible();
		await expect(demo.getByText('Đã thấy 3 vùng chữ · giữ yên máy')).toBeVisible();
		await demo.getByRole('button', { name: 'Chụp ảnh', exact: true }).click();

		await expect(demo.getByText('Ảnh đạt yêu cầu').first()).toBeVisible();
		await demo.getByRole('button', { name: 'Dùng ảnh này' }).click();
		await demo.getByRole('button', { name: 'Xem kết quả đọc nhãn' }).click();

		await expect(demo.getByText('AbaGreen 3.6EC').first()).toBeVisible();
		await expect(demo.getByText('AI đọc rõ 98%')).toBeVisible();
		await expect(demo.getByText('Abamectin')).toBeVisible();
		await expect(demo.getByText('7 ngày', { exact: true })).toBeVisible();

		await demo.getByRole('button', { name: 'Sửa thông tin' }).first().click();
		await expect(page.getByRole('heading', { name: 'Sửa thông tin nhãn' })).toBeVisible();
		await page.getByLabel('Liều dùng').fill('12 ml/bình 16 lít');
		await page.getByRole('button', { name: 'Lưu thông tin' }).click();
		await expect(demo.getByText('12 ml/bình 16 lít').first()).toBeVisible();

		await demo.getByRole('button', { name: 'Kiểm tra trước khi phun' }).click();
		await expect(demo.getByText(/Kết luận A\/B\/C do Rule Engine/)).toBeVisible();

		await demo.getByRole('button', { name: 'Thử nhãn không đọc rõ / không có CSDL' }).click();
		await expect(demo.getByText('Sản phẩm chưa có trong CSDL')).toBeVisible();
		await expect(demo.getByText('Tối đa mức B', { exact: true })).toBeVisible();
		await expect(demo.getByText('An toàn', { exact: true })).toHaveCount(0);

		await demo.getByRole('button', { name: 'Kiểm tra trước khi phun' }).click();
		await expect(demo.getByText(/không kết luận A/)).toBeVisible();
	});
});
