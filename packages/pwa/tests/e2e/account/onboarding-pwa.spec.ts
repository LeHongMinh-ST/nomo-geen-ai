import { expect, test } from '@playwright/test';

test.describe('Onboarding, hồ sơ, thông báo & PWA/offline', () => {
	test('onboarding chính: Tỉnh/Xã + GPS → loại hình → loài → chi tiết điều kiện → mục tiêu → hoàn tất', async ({
		page,
	}) => {
		await page.goto('/design-system');
		await expect(page.getByRole('heading', { name: 'Luồng onboarding mẫu' })).toBeVisible();
		const flow = page.getByRole('region', { name: 'Luồng onboarding mẫu' });
		await flow.scrollIntoViewIfNeeded();
		await expect(flow.getByText('Bước 0/5 · Chọn cách bắt đầu')).toBeVisible();

		await flow.getByRole('button', { name: /Khai báo trang trại/ }).click();
		await expect(flow.getByText('Bước 1/5 · Vị trí')).toBeVisible();
		await expect(flow.getByText(/Quận\/Huyện/)).toHaveCount(0);

		await flow.getByRole('button', { name: /Tỉnh\/Thành phố/ }).click();
		await flow.getByRole('option', { name: 'Hà Nội' }).click();
		await flow.getByRole('button', { name: /Xã\/Phường/ }).click();
		await flow.getByRole('option', { name: 'Xã Uy Nỗ' }).click();
		await flow.getByRole('button', { name: 'Dùng vị trí hiện tại' }).click();
		await expect(flow.getByText('Tọa độ làm tròn: 21.03, 105.80')).toBeVisible();
		await expect(flow.getByText(/Vùng khí hậu & mùa vụ: Đồng bằng Bắc Bộ/)).toBeVisible();
		await flow.getByRole('button', { name: 'Tiếp tục' }).click();

		await expect(flow.getByText('Bước 2/5 · Loại hình sản xuất')).toBeVisible();
		await flow.getByRole('button', { name: /Vườn sau nhà/ }).click();
		await flow.getByRole('button', { name: /Chăn nuôi/ }).click();
		await expect(flow.getByText(/Mô hình VAC/)).toBeVisible();
		await flow.getByRole('button', { name: 'Tiếp tục' }).click();

		await expect(flow.getByText('Bước 3/5 · Cây trồng, vật nuôi')).toBeVisible();
		await flow.getByRole('button', { name: 'Cải ngọt' }).click();
		await flow.getByRole('button', { name: 'Gà ta' }).click();
		await expect(flow.getByText('Đã chọn 2 loại')).toBeVisible();
		await flow.getByRole('button', { name: 'Tiếp tục' }).click();

		await expect(flow.getByText('Bước 4/5 · Chi tiết từng loại')).toBeVisible();
		await expect(flow.getByText('Mục 1/2')).toBeVisible();
		await flow.getByLabel('Diện tích').fill('20');
		await flow.getByRole('button', { name: 'Loại tiếp theo' }).click();
		await expect(flow.getByText('Mục 2/2')).toBeVisible();
		await expect(flow.getByLabel('Số con')).toBeVisible();
		await flow.getByLabel('Số con').fill('30');
		await flow.getByRole('button', { name: 'Tiếp tục' }).click();

		await expect(flow.getByText('Bước 5/5 · Mục tiêu & người cần chú ý')).toBeVisible();
		await flow.getByRole('button', { name: 'Sản xuất an toàn' }).click();
		await expect(flow.getByText(/không phải chứng nhận hữu cơ/)).toBeVisible();
		await flow.getByRole('button', { name: 'Hoàn tất khai báo' }).click();

		await expect(flow.getByText('Trang trại Vườn nhà cô Lan đã sẵn sàng')).toBeVisible();
		await expect(flow.getByText('Xã Uy Nỗ, Hà Nội')).toBeVisible();
		await expect(flow.getByRole('button', { name: 'Xem lịch chăm sóc' })).toBeVisible();
		await expect(flow.getByText('Tưới cải ngọt luống 1')).toBeVisible();

		await flow.getByRole('button', { name: 'Bắt đầu lại luồng onboarding' }).click();
		await expect(flow.getByText('Bước 0/5 · Chọn cách bắt đầu')).toBeVisible();
	});

	test('đăng nhập số điện thoại + OTP mẫu và trạng thái PWA/offline', async ({ page }) => {
		await page.goto('/design-system');
		await expect(page.getByRole('heading', { name: 'Luồng onboarding mẫu' })).toBeVisible();
		const region = page.getByRole('region', {
			name: 'Onboarding, hồ sơ, thông báo & PWA/offline',
		});
		const login = page.getByRole('region', {
			name: 'Đăng nhập số điện thoại và OTP mẫu',
		});
		await login.scrollIntoViewIfNeeded();

		await login.getByRole('textbox', { name: 'Số điện thoại' }).fill('912345678');
		await login.getByRole('button', { name: 'Nhận mã xác thực' }).click();
		await expect(login.getByText(/Nhập 6 chữ số đã gửi tới số \+84 912345678/)).toBeVisible();
		const digits = '123456';
		for (let index = 0; index < digits.length; index += 1) {
			await login.getByLabel(`Mã xác thực OTP ký tự ${index + 1}`).fill(digits[index] ?? '');
		}
		await expect(login.getByText(/Đăng nhập mẫu thành công cho \+84 912345678/)).toBeVisible();

		await expect(region.getByText('Đang offline').first()).toBeVisible();
		await region.getByRole('button', { name: 'Xem hàng đợi' }).first().click();
		const queue = page.getByRole('dialog');
		await expect(queue.getByRole('heading', { name: 'Hàng đợi đồng bộ' })).toBeVisible();
		await expect(queue.getByText('Ghi âm: Sáng nay cho gà ăn 3 kg cám')).toBeVisible();
		await page.keyboard.press('Escape');

		await region.getByRole('button', { name: 'Cài ứng dụng' }).first().click();
		await expect(region.getByText('Đã mở hộp thoại cài đặt mẫu.')).toBeVisible();
	});
});
