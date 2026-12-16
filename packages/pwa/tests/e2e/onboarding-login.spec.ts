import { expect, test } from '@playwright/test';

test.describe('Start flow', () => {
	test('splash tự chuyển qua 3 màn giới thiệu đến đăng nhập', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByAltText('NomoGreen')).toBeVisible();
		await expect(page.getByText('và sức khỏe gia đình')).toBeVisible();

		await expect(
			page.getByRole('heading', { level: 1, name: 'Hỏi gì cũng có AI' }),
			'Splash tự sang màn giới thiệu 1',
		).toBeVisible({ timeout: 6000 });

		await page.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Phun đúng – Thu hoạch an toàn' }),
		).toBeVisible();
		await expect(page.getByRole('img', { name: 'Màn giới thiệu 2 trên 3' })).toBeVisible();

		await page.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(
			page.getByRole('heading', {
				level: 1,
				name: 'Rau nhà mình – Bữa ăn khỏe cả nhà',
			}),
		).toBeVisible();
		await expect(page.getByRole('img', { name: 'Màn giới thiệu 3 trên 3' })).toBeVisible();

		await page.getByRole('button', { name: 'Bắt đầu' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
	});

	test('nút Bỏ qua chuyển thẳng tới đăng nhập', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1, name: 'Hỏi gì cũng có AI' })).toBeVisible({
			timeout: 6000,
		});

		await page.getByRole('button', { name: 'Bỏ qua' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
	});
});

test.describe('Login screen', () => {
	test('có OTP và tài khoản/mật khẩu, bỏ Apple, kiểm tra hợp lệ và phản hồi', async ({ page }) => {
		await page.goto('/login');
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();

		await expect(page.getByRole('tab', { name: 'Số điện thoại' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByRole('tab', { name: 'Tài khoản' })).toBeVisible();
		await expect(page.getByRole('button', { name: /apple/i })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Đăng nhập bằng Zalo' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Đăng nhập bằng Google' })).toBeVisible();

		const phoneInput = page.getByRole('textbox', { name: 'Số điện thoại', exact: true });
		await phoneInput.fill('0912345678');
		await expect(phoneInput).toHaveValue('912 345 678');
		await expect(page.getByRole('img', { name: 'Số điện thoại hợp lệ' })).toBeVisible();

		await page.getByRole('button', { name: 'Nhận mã OTP' }).click();
		await expect(page.getByRole('status')).toContainText('Số điện thoại hợp lệ');

		await phoneInput.fill('123');
		await page.getByRole('button', { name: 'Nhận mã OTP' }).click();
		await expect(page.getByText('Số điện thoại chưa hợp lệ')).toBeVisible();
		await expect(page.getByRole('img', { name: 'Số điện thoại hợp lệ' })).toHaveCount(0);

		await page.getByRole('tab', { name: 'Tài khoản' }).click();
		await expect(page.getByRole('textbox', { name: 'Tài khoản', exact: true })).toBeVisible();
		const passwordInput = page.getByLabel('Mật khẩu', { exact: true });
		await expect(passwordInput).toHaveAttribute('type', 'password');
		await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
		await expect(passwordInput).toHaveAttribute('type', 'text');
		await page.getByRole('button', { name: 'Ẩn mật khẩu' }).click();
		await expect(passwordInput).toHaveAttribute('type', 'password');

		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page.getByText('Nhập tài khoản.')).toBeVisible();
		await expect(page.getByText('Nhập mật khẩu.')).toBeVisible();

		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill('lan@example.com');
		await passwordInput.fill('matkhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page.getByRole('status')).toContainText('Thông tin hợp lệ');
	});
});
