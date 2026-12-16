import { expect, test } from '@playwright/test';

test.describe('Start flow', () => {
	test('splash qua 3 màn giới thiệu đến đăng nhập', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByAltText('NomoGreen', { exact: true })).toBeVisible();
		await expect(page.getByText('và bữa ăn gia đình')).toBeVisible();

		await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chụp ảnh hoặc nói câu hỏi' }),
		).toBeVisible();

		await page.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Ghi ngày phun, nhớ ngày thu hoạch' }),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Màn giới thiệu 2' })).toHaveAttribute(
			'aria-current',
			'step',
		);
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chụp ảnh hoặc nói câu hỏi' }),
		).toHaveCount(0);

		await page.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(
			page.getByRole('heading', {
				level: 1,
				name: 'Hôm nay nấu gì cho cả nhà?',
			}),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Màn giới thiệu 3' })).toHaveAttribute(
			'aria-current',
			'step',
		);
		await expect(
			page.getByRole('heading', { level: 1, name: 'Ghi ngày phun, nhớ ngày thu hoạch' }),
		).toHaveCount(0);

		await page.getByRole('button', { name: 'Bắt đầu' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
	});

	test('bấm chấm tiến trình để quay lại màn trước', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
		await page.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Ghi ngày phun, nhớ ngày thu hoạch' }),
		).toBeVisible();

		await page.getByRole('button', { name: 'Màn giới thiệu 1' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chụp ảnh hoặc nói câu hỏi' }),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Màn giới thiệu 1' })).toHaveAttribute(
			'aria-current',
			'step',
		);
	});

	test('nút Bỏ qua chuyển thẳng tới đăng nhập', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chụp ảnh hoặc nói câu hỏi' }),
		).toBeVisible();

		await page.getByRole('button', { name: 'Bỏ qua' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
	});

	test('liên kết Đăng nhập ở splash chuyển thẳng tới đăng nhập', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
	});
});

test.describe('Login screen', () => {
	test('chỉ có tài khoản/mật khẩu, chấp nhận SĐT hoặc email', async ({ page }) => {
		await page.goto('/login');
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
		await expect(page.getByRole('tab')).toHaveCount(0);
		await expect(page.getByRole('button', { name: /nhận mã otp|zalo|google|apple/i })).toHaveCount(
			0,
		);

		const usernameInput = page.getByRole('textbox', { name: 'Tài khoản', exact: true });
		await expect(usernameInput).toHaveAttribute('placeholder', 'Số điện thoại hoặc email');
		const passwordInput = page.getByLabel('Mật khẩu', { exact: true });
		await expect(passwordInput).toHaveAttribute('type', 'password');
		await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
		await expect(passwordInput).toHaveAttribute('type', 'text');
		await page.getByRole('button', { name: 'Ẩn mật khẩu' }).click();
		await expect(passwordInput).toHaveAttribute('type', 'password');

		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page.getByText('Nhập tài khoản.')).toBeVisible();
		await expect(page.getByText('Nhập mật khẩu.')).toBeVisible();

		await usernameInput.fill('0912345678');
		await passwordInput.fill('matkhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();

		await page.goto('/login');
		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill('lan@example.com');
		await page.getByLabel('Mật khẩu', { exact: true }).fill('matkhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page).toHaveURL(/\/home$/);
	});
});
