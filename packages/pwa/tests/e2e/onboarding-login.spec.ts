import { expect, test } from '@playwright/test';
import {
	API_BASE_URL,
	isApiResponse,
	registerAccount,
	SESSION_STORAGE_KEY,
	type StoredSession,
	uniqueEmail,
	uniquePhone,
} from './helpers';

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
	});

	test('đăng nhập bằng SĐT gọi API thật, lưu token, gọi /households/me và khôi phục khi reload', async ({
		page,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone });

		await page.goto('/login');
		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill(phone);
		await page.getByLabel('Mật khẩu', { exact: true }).fill('MatKhau123');

		const loginResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/login', 'POST'),
		);
		const householdResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me', 'GET'),
		);
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

		expect((await loginResponse).status()).toBe(200);
		expect((await householdResponse).ok()).toBe(true);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();

		const stored = await page.evaluate(
			(key) => JSON.parse(window.localStorage.getItem(key) ?? 'null'),
			SESSION_STORAGE_KEY,
		);
		expect(stored.accessToken).toBeTruthy();
		expect(stored.refreshToken).toBeTruthy();
		expect(stored.household.displayName).toBe('Nguyễn Thị Lan');

		const restoreResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/me', 'GET'),
		);
		await page.reload();
		expect((await restoreResponse).status()).toBe(200);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();
	});

	test('đăng nhập bằng email gọi API thật và vào trang chủ', async ({ page, request }) => {
		const email = uniqueEmail('login-email');
		await registerAccount(request, { loginIdentifier: email });

		await page.goto('/login');
		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill(email);
		await page.getByLabel('Mật khẩu', { exact: true }).fill('MatKhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();
	});

	test('sai mật khẩu hiển thị lỗi backend và không lưu phiên', async ({ page, request }) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone });

		await page.goto('/login');
		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill(phone);
		await page.getByLabel('Mật khẩu', { exact: true }).fill('SaiMatKhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

		await expect(page.getByRole('alert')).toContainText(
			'Số điện thoại/email hoặc mật khẩu không đúng.',
		);
		await expect(page).toHaveURL(/\/login$/);
		expect(
			await page.evaluate((key) => window.localStorage.getItem(key), SESSION_STORAGE_KEY),
		).toBeNull();
	});

	test('tự refresh access token khi gặp 401 rồi tiếp tục vào trang chủ', async ({
		page,
		request,
	}) => {
		const session = await registerAccount(request);
		expect(session.accessToken).toBeTruthy();

		await page.addInitScript(
			({ key, value }) => {
				window.localStorage.setItem(key, JSON.stringify(value));
			},
			{
				key: SESSION_STORAGE_KEY,
				value: { ...session, accessToken: 'expired-access-token' },
			},
		);

		const refreshResponse = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/refresh', 'POST') && response.status() === 200,
		);
		const meResponse = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/me', 'GET') && response.status() === 200,
		);
		await page.goto('/home');

		expect((await refreshResponse).status()).toBe(200);
		const me = await meResponse;
		expect(me.status()).toBe(200);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();

		const stored = (await page.evaluate(
			(key) => JSON.parse(window.localStorage.getItem(key) ?? 'null'),
			SESSION_STORAGE_KEY,
		)) as StoredSession;
		expect(stored.accessToken).not.toBe('expired-access-token');
		expect(stored.accessToken.length).toBeGreaterThan(20);
	});

	test('401 không refresh được thì xoá phiên và điều về /login', async ({ page, request }) => {
		const session = await registerAccount(request);
		await page.addInitScript(
			({ key, value }) => {
				window.localStorage.setItem(key, JSON.stringify(value));
			},
			{
				key: SESSION_STORAGE_KEY,
				value: {
					...session,
					accessToken: 'expired-access-token',
					refreshToken: 'invalid-refresh-token',
				},
			},
		);

		await page.goto('/home');

		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
		expect(
			await page.evaluate((key) => window.localStorage.getItem(key), SESSION_STORAGE_KEY),
		).toBeNull();
	});

	test('đăng ký tài khoản mới gọi API thật, lưu phiên và vào trang chủ', async ({
		page,
		request,
	}) => {
		const email = uniqueEmail('register');
		await page.goto('/login');
		await page.getByRole('link', { name: 'Đăng ký ngay' }).click();
		await expect(page).toHaveURL(/\/register$/);

		await page.getByLabel('Họ và tên', { exact: true }).fill('Trần Văn Nông');
		await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill(email);
		await page.getByLabel('Mật khẩu', { exact: true }).fill('MatKhau123');
		await page.getByLabel('Mã tỉnh/thành phố', { exact: true }).fill('01');
		await page.getByLabel('Mã xã/phường', { exact: true }).fill('00001');

		const registerResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/register', 'POST'),
		);
		const householdResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me', 'GET'),
		);
		await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();

		expect((await registerResponse).status()).toBe(201);
		expect((await householdResponse).ok()).toBe(true);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Trần Văn Nông/ }),
		).toBeVisible();

		const stored = await page.evaluate(
			(key) => JSON.parse(window.localStorage.getItem(key) ?? 'null'),
			SESSION_STORAGE_KEY,
		);
		expect(stored.household.displayName).toBe('Trần Văn Nông');
		expect(stored.account.loginIdentifier).toBe(email);
		expect(stored.accessToken).toBeTruthy();
		expect(stored.refreshToken).toBeTruthy();

		const loginCheck = await request.post(`${API_BASE_URL}/auth/login`, {
			data: { loginIdentifier: email, password: 'MatKhau123' },
		});
		expect(loginCheck.status()).toBe(200);
	});
});
