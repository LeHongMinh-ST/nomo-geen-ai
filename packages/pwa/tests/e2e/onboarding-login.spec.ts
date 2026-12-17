import { expect, type Page, test } from '@playwright/test';
import {
	API_BASE_URL,
	CSRF_COOKIE_NAME,
	isApiResponse,
	REFRESH_COOKIE_NAME,
	registerAccount,
	uniqueEmail,
	uniquePhone,
} from './helpers';

const API_COOKIE_URL = `${new URL(API_BASE_URL).origin}/api/v1/auth`;

async function storageSnapshot(page: Page) {
	return page.evaluate(() => ({
		local: { ...window.localStorage },
		session: { ...window.sessionStorage },
	}));
}

async function fillLogin(page: Page, identifier: string, password = 'MatKhau123') {
	await page.goto('/login');
	await page.getByRole('textbox', { name: 'Tài khoản', exact: true }).fill(identifier);
	await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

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

	test('đăng nhập bằng SĐT: cookie HttpOnly + CSRF, không lưu token localStorage, gọi /households/me và khôi phục khi reload', async ({
		page,
		context,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone });

		const loginResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/login', 'POST'),
		);
		const householdResponsePromise = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me', 'GET'),
		);
		await fillLogin(page, phone);

		const loginResponse = await loginResponsePromise;
		expect(loginResponse.status()).toBe(200);
		const loginBody = await loginResponse.json();
		expect(loginBody.accessToken).toBeTruthy();
		expect(loginBody.refreshToken).toBeUndefined();
		expect((await householdResponsePromise).ok()).toBe(true);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();

		const cookies = await context.cookies(API_COOKIE_URL);
		const refreshCookie = cookies.find((cookie) => cookie.name === REFRESH_COOKIE_NAME);
		expect(refreshCookie).toBeTruthy();
		expect(refreshCookie?.httpOnly).toBe(true);
		expect(refreshCookie?.sameSite).toBe('Lax');
		expect(refreshCookie?.path).toBe('/api/v1/auth');
		expect(refreshCookie?.value.length).toBeGreaterThan(20);
		const csrfCookie = cookies.find((cookie) => cookie.name === CSRF_COOKIE_NAME);
		expect(csrfCookie).toBeTruthy();
		expect(csrfCookie?.httpOnly).toBe(false);
		expect(csrfCookie?.sameSite).toBe('Lax');
		expect(csrfCookie?.path).toBe('/');

		const documentCookies = await page.evaluate(() => document.cookie);
		expect(documentCookies).toContain(`${CSRF_COOKIE_NAME}=`);
		expect(documentCookies).not.toContain(REFRESH_COOKIE_NAME);
		const storage = await storageSnapshot(page);
		expect(JSON.stringify(storage)).not.toContain('refreshToken');
		expect(JSON.stringify(storage)).not.toContain(refreshCookie?.value ?? 'unlikely-token');
		expect(Object.keys(storage.local).some((key) => key.startsWith('nomogreen-auth'))).toBe(false);

		const restoreRefresh = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/refresh', 'POST') && response.status() === 200,
		);
		const restoreMe = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/me', 'GET') && response.status() === 200,
		);
		const restoreHousehold = page.waitForResponse(
			(response) => isApiResponse(response, '/households/me', 'GET') && response.status() === 200,
		);
		await page.reload();
		expect((await restoreRefresh).status()).toBe(200);
		expect((await restoreMe).status()).toBe(200);
		expect((await restoreHousehold).status()).toBe(200);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();

		const rotated = (await context.cookies(API_COOKIE_URL)).find(
			(cookie) => cookie.name === REFRESH_COOKIE_NAME,
		);
		expect(rotated?.value).toBeTruthy();
		expect(rotated?.value).not.toBe(refreshCookie?.value);
	});

	test('mở app từ start_url "/" với cookie hợp lệ khôi phục phiên và vào /home', async ({
		page,
		context,
	}) => {
		await registerAccount(context.request);
		const refreshResponse = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/refresh', 'POST') && response.status() === 200,
		);
		const meResponse = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/me', 'GET') && response.status() === 200,
		);

		await page.goto('/');

		expect((await refreshResponse).status()).toBe(200);
		expect((await meResponse).status()).toBe(200);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Bắt đầu', exact: true })).toHaveCount(0);
	});

	test('đăng nhập bằng email gọi API thật và vào trang chủ', async ({ page, request }) => {
		const email = uniqueEmail('login-email');
		await registerAccount(request, { loginIdentifier: email });

		await fillLogin(page, email);

		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();
	});

	test('sai mật khẩu hiển thị lỗi backend và không tạo phiên', async ({
		page,
		context,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone });

		await fillLogin(page, phone, 'SaiMatKhau123');

		await expect(page.getByRole('alert')).toContainText(
			'Số điện thoại/email hoặc mật khẩu không đúng.',
		);
		await expect(page).toHaveURL(/\/login$/);
		const cookies = await context.cookies(API_COOKIE_URL);
		expect(cookies.some((cookie) => cookie.name === REFRESH_COOKIE_NAME)).toBe(false);
		const storage = await storageSnapshot(page);
		expect(Object.keys(storage.local).some((key) => key.startsWith('nomogreen-auth'))).toBe(false);
	});

	test('tự refresh access token khi gặp 401 rồi tiếp tục vào trang chủ', async ({
		page,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone });

		let forced401 = false;
		await page.route('**/api/v1/households/me', async (route) => {
			if (!forced401 && route.request().method() === 'GET') {
				forced401 = true;
				await route.fulfill({
					status: 401,
					contentType: 'application/json',
					body: JSON.stringify({
						statusCode: 401,
						error: 'Unauthorized',
						code: 'UNAUTHENTICATED',
						message: 'expired',
					}),
				});
				return;
			}
			await route.continue();
		});

		const refreshResponse = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/refresh', 'POST') && response.status() === 200,
		);
		const householdResponse = page.waitForResponse(
			(response) => isApiResponse(response, '/households/me', 'GET') && response.status() === 200,
		);
		await fillLogin(page, phone);

		expect((await refreshResponse).status()).toBe(200);
		expect((await householdResponse).status()).toBe(200);
		expect(forced401).toBe(true);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Nguyễn Thị Lan/ }),
		).toBeVisible();
	});

	test('401 và refresh thất bại thì xoá phiên và điều về /login', async ({
		page,
		context,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone });
		await fillLogin(page, phone);
		await expect(page).toHaveURL(/\/home$/);

		const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
		await nav.getByRole('button', { name: 'Cá nhân' }).click();
		await page.getByRole('link', { name: 'Cài đặt', exact: true }).click();
		await expect(page).toHaveURL(/\/profile\/settings$/);

		await context.clearCookies({ name: REFRESH_COOKIE_NAME });
		await page.route('**/api/v1/households/me/preferences', (route) =>
			route.fulfill({
				status: 401,
				contentType: 'application/json',
				body: JSON.stringify({
					statusCode: 401,
					error: 'Unauthorized',
					code: 'UNAUTHENTICATED',
					message: 'expired',
				}),
			}),
		);
		const refreshFailed = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/refresh', 'POST') && response.status() === 401,
		);
		await page.getByRole('switch', { name: /Chữ to/ }).click();

		expect((await refreshFailed).status()).toBe(401);
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible();
		const cookies = await context.cookies(API_COOKIE_URL);
		expect(cookies.some((cookie) => cookie.name === REFRESH_COOKIE_NAME)).toBe(false);
		const storage = await storageSnapshot(page);
		expect(Object.keys(storage.local).some((key) => key.startsWith('nomogreen-auth'))).toBe(false);
	});

	test('đăng ký tài khoản mới gọi API thật, đặt cookie HttpOnly và vào trang chủ', async ({
		page,
		context,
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

		const register = await registerResponse;
		expect(register.status()).toBe(201);
		const registerBody = await register.json();
		expect(registerBody.accessToken).toBeTruthy();
		expect(registerBody.refreshToken).toBeUndefined();
		expect((await householdResponse).ok()).toBe(true);
		await expect(page).toHaveURL(/\/home$/);
		await expect(
			page.getByRole('heading', { level: 1, name: /Chào buổi sáng.*Trần Văn Nông/ }),
		).toBeVisible();

		const cookies = await context.cookies(API_COOKIE_URL);
		const refreshCookie = cookies.find((cookie) => cookie.name === REFRESH_COOKIE_NAME);
		expect(refreshCookie?.httpOnly).toBe(true);
		expect(refreshCookie?.sameSite).toBe('Lax');
		const csrfCookie = cookies.find((cookie) => cookie.name === CSRF_COOKIE_NAME);
		expect(csrfCookie?.httpOnly).toBe(false);
		const storage = await storageSnapshot(page);
		expect(JSON.stringify(storage)).not.toContain('refreshToken');

		const loginCheck = await request.post(`${API_BASE_URL}/auth/login`, {
			data: { loginIdentifier: email, password: 'MatKhau123' },
		});
		expect(loginCheck.status()).toBe(200);
	});
});
