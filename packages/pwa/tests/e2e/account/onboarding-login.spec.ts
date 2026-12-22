import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import {
	API_BASE_URL,
	CSRF_COOKIE_NAME,
	isApiResponse,
	REFRESH_COOKIE_NAME,
	registerAccount,
	uniquePhone,
} from '../helpers';

const API_COOKIE_URL = `${new URL(API_BASE_URL).origin}/api/v1/auth`;
const PASSWORD = 'MatKhau123';

async function storageSnapshot(page: Page) {
	return page.evaluate(() => ({
		local: { ...window.localStorage },
		session: { ...window.sessionStorage },
	}));
}

async function expectNoSecretsInStorage(page: Page, tokens: string[] = []) {
	const storage = await storageSnapshot(page);
	const serialized = JSON.stringify(storage);
	expect(serialized).not.toContain('refreshToken');
	expect(serialized).not.toContain('accessToken');
	for (const token of tokens) expect(serialized).not.toContain(token);
	expect(Object.keys(storage.local).some((key) => key.startsWith('nomogreen-auth'))).toBe(false);
}

async function expectSessionCookies(page: Page, context: BrowserContext) {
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
	return { refreshCookie, csrfCookie };
}

async function fillRegister(
	page: Page,
	input: { name: string; phone: string; password: string; confirm?: string },
) {
	await page.getByLabel('Họ và tên', { exact: true }).fill(input.name);
	await page.getByLabel('Số điện thoại', { exact: true }).fill(input.phone);
	await page.getByLabel('Mật khẩu', { exact: true }).fill(input.password);
	await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(input.confirm ?? input.password);
}

async function fillLogin(page: Page, phone: string, password = PASSWORD) {
	await page.getByLabel('Số điện thoại', { exact: true }).fill(phone);
	await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
}

function hasVerticalOverflow(page: Page): Promise<boolean> {
	return page.evaluate(() => {
		const root = document.scrollingElement ?? document.documentElement;
		return root.scrollHeight > window.innerHeight + 1;
	});
}

test.describe('Màn mở app và onboarding', () => {
	test('mở app → 3 trang giới thiệu → đăng nhập', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('img', { name: 'NomoGreen AI', exact: true })).toBeVisible();
		await expect(page.locator('img[src*="logo-nomogreen-wordmark.webp"]')).toBeVisible();
		await expect(page.getByText('Trợ lý AI cho nhà nông')).toBeVisible();

		await page.getByRole('button', { name: 'Bắt đầu giới thiệu' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chụp ảnh hoặc nói câu hỏi' }),
		).toBeVisible();

		await page.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Ghi ngày phun, nhớ ngày thu hoạch' }),
		).toBeVisible();

		await page.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Hôm nay nấu gì cho cả nhà?' }),
		).toBeVisible();

		await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chào mừng bạn trở lại' }),
		).toBeVisible();

		await page.goto('/');
		await expect(page).toHaveURL(/\/login$/);
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chào mừng bạn trở lại' }),
		).toBeVisible();
	});

	test('bấm chấm tiến trình để chọn trang và Bỏ qua tới đăng nhập', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Màn giới thiệu 2' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Ghi ngày phun, nhớ ngày thu hoạch' }),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Màn giới thiệu 2' })).toHaveCount(1);
		await expect(page.getByRole('button', { name: 'Màn giới thiệu 2' })).toHaveAttribute(
			'aria-current',
			'step',
		);

		await page.getByRole('button', { name: 'Màn giới thiệu 1' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chụp ảnh hoặc nói câu hỏi' }),
		).toBeVisible();

		await page.getByRole('button', { name: 'Bỏ qua' }).click();
		await expect(page).toHaveURL(/\/login$/);
	});
});

test.describe('Màn đăng nhập', () => {
	test('hiển thị đúng trường, hiện/ẩn mật khẩu và kiểm tra bắt buộc', async ({ page }) => {
		await page.goto('/login');
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chào mừng bạn trở lại' }),
		).toBeVisible();
		await expect(page.getByLabel('Số điện thoại', { exact: true })).toHaveAttribute(
			'placeholder',
			'Nhập số điện thoại',
		);
		const passwordInput = page.getByLabel('Mật khẩu', { exact: true });
		await expect(passwordInput).toHaveAttribute('type', 'password');

		await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
		await expect(passwordInput).toHaveAttribute('type', 'text');
		await page.getByRole('button', { name: 'Ẩn mật khẩu' }).click();
		await expect(passwordInput).toHaveAttribute('type', 'password');

		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page.getByRole('alert')).toHaveText('Vui lòng nhập số điện thoại.');
		await expect(page).toHaveURL(/\/login$/);

		await page.getByLabel('Số điện thoại', { exact: true }).fill('912345678');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page.getByRole('alert')).toHaveText('Vui lòng nhập mật khẩu.');
	});

	test('vừa một màn hình không cần cuộn và luôn thấy lối Đăng ký', async ({ page }) => {
		for (const viewport of [
			{ width: 390, height: 844 },
			{ width: 360, height: 640 },
		]) {
			await page.setViewportSize(viewport);
			await page.goto('/login');
			const register = page.getByRole('button', { name: 'Đăng ký', exact: true });
			await expect(register).toBeInViewport();
			expect(await hasVerticalOverflow(page)).toBe(false);

			await page.getByRole('button', { name: 'Quên mật khẩu?' }).click();
			await expect(page.getByRole('status')).toBeVisible();
			await expect(register).toBeInViewport();
			expect(await hasVerticalOverflow(page)).toBe(false);
		}
	});

	test('đăng nhập bằng số điện thoại: API thật, cookie HttpOnly, vào /home và khôi phục khi reload', async ({
		page,
		context,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone, displayName: 'Nguyễn Thị Lan' });

		const loginResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/login', 'POST'),
		);
		const householdResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me', 'GET'),
		);
		await page.goto('/login');
		// Ô nhập hiển thị tiền tố +84: nhập 9 số, client chuẩn hoá thành số 0 đầu.
		await fillLogin(page, phone.slice(1));
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

		const login = await loginResponse;
		expect(login.status()).toBe(200);
		const body = await login.json();
		expect(body.accessToken).toBeTruthy();
		expect(body.refreshToken).toBeUndefined();
		expect(body.account.loginIdentifier).toBe(phone);
		expect((await householdResponse).ok()).toBe(true);

		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Chụp ảnh' })).toBeVisible();

		const { refreshCookie } = await expectSessionCookies(page, context);
		await expectNoSecretsInStorage(page, [
			refreshCookie?.value ?? 'unlikely-refresh-token',
			body.accessToken,
		]);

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
		await expect(page.getByText(/Chào buổi (sáng|chiều|tối),/)).toBeVisible();

		const rotated = (await context.cookies(API_COOKIE_URL)).find(
			(cookie) => cookie.name === REFRESH_COOKIE_NAME,
		);
		expect(rotated?.value).toBeTruthy();
		expect(rotated?.value).not.toBe(refreshCookie?.value);
	});

	test('sai mật khẩu hiển thị lỗi backend và không tạo phiên', async ({
		page,
		context,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone });

		const loginResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/login', 'POST'),
		);
		await page.goto('/login');
		await fillLogin(page, phone, 'SaiMatKhau123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

		expect((await loginResponse).status()).toBe(401);
		await expect(page.getByRole('alert')).toContainText(
			'Số điện thoại/email hoặc mật khẩu không đúng.',
		);
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeEnabled();

		const cookies = await context.cookies(API_COOKIE_URL);
		expect(cookies.some((cookie) => cookie.name === REFRESH_COOKIE_NAME)).toBe(false);
		await expectNoSecretsInStorage(page);
	});

	test('số điện thoại sai định dạng hiển thị lỗi backend', async ({ page }) => {
		await page.goto('/login');
		await fillLogin(page, '123');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page.getByRole('alert')).toHaveText('Số điện thoại hoặc email không hợp lệ.');
		await expect(page).toHaveURL(/\/login$/);
	});

	test('khôi phục mật khẩu và mạng xã hội hiển thị thông báo chưa hỗ trợ', async ({ page }) => {
		await page.goto('/login');
		await page.getByRole('button', { name: 'Quên mật khẩu?' }).click();
		await expect(page.getByRole('status')).toContainText(
			'Khôi phục mật khẩu sẽ hoạt động khi máy chủ xác thực được kết nối.',
		);
		await page.getByRole('button', { name: 'Tiếp tục với Zalo' }).click();
		await expect(page.getByRole('status')).toContainText('Đăng nhập bằng Zalo sẽ sớm được hỗ trợ.');
	});

	test('mở route được bảo vệ khi chưa đăng nhập sẽ về /login', async ({ page }) => {
		await page.goto('/home');
		await expect(page).toHaveURL(/\/login$/);
		await expect(
			page.getByRole('heading', { level: 1, name: 'Chào mừng bạn trở lại' }),
		).toBeVisible();
	});
});

test.describe('Màn đăng ký', () => {
	test('kiểm tra họ tên, số điện thoại, mật khẩu, xác nhận, điều khoản trước khi gọi API', async ({
		page,
	}) => {
		const registerRequests: string[] = [];
		page.on('request', (request) => {
			if (request.url().includes('/auth/register')) registerRequests.push(request.url());
		});

		await page.goto('/login');
		await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
		await expect(page).toHaveURL(/\/register$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Tạo tài khoản mới' })).toBeVisible();
		const agree = page.getByRole('checkbox', {
			name: 'Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật',
		});
		await expect(agree).toBeChecked();

		const submit = page.getByRole('button', { name: 'Tạo tài khoản', exact: true });
		await submit.click();
		await expect(page.getByRole('alert')).toHaveText('Vui lòng nhập họ và tên.');

		await page.getByLabel('Họ và tên', { exact: true }).fill('Trần Văn Nông');
		await page.getByLabel('Số điện thoại', { exact: true }).fill('123');
		await submit.click();
		await expect(page.getByRole('alert')).toHaveText('Số điện thoại chưa hợp lệ.');

		await page.getByLabel('Số điện thoại', { exact: true }).fill('912345678');
		await page.getByLabel('Mật khẩu', { exact: true }).fill('ngan');
		await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('ngan');
		await submit.click();
		await expect(page.getByRole('alert')).toHaveText('Mật khẩu cần ít nhất 8 ký tự.');

		await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
		await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('MatKhau124');
		await submit.click();
		await expect(page.getByRole('alert')).toHaveText('Mật khẩu xác nhận không khớp.');

		await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(PASSWORD);
		await agree.uncheck();
		await submit.click();
		await expect(page.getByRole('alert')).toHaveText(
			'Vui lòng đồng ý với Điều khoản sử dụng và Chính sách bảo mật.',
		);
		expect(registerRequests).toHaveLength(0);
		await expect(page).toHaveURL(/\/register$/);
	});

	test('đăng ký tài khoản mới qua UI: API thật, cookie HttpOnly, vào /home và reload khôi phục phiên', async ({
		page,
		context,
	}) => {
		const phone = uniquePhone();
		await page.goto('/login');
		await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
		await expect(page).toHaveURL(/\/register$/);

		await fillRegister(page, {
			name: '  Trần Văn Nông  ',
			phone: phone.slice(1),
			password: PASSWORD,
		});

		const registerPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/register', 'POST'),
		);
		const householdPromise = page.waitForResponse((response) =>
			isApiResponse(response, '/households/me', 'GET'),
		);
		await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();

		const register = await registerPromise;
		expect(register.status()).toBe(201);
		const body = await register.json();
		expect(body.accessToken).toBeTruthy();
		expect(body.refreshToken).toBeUndefined();
		expect(body.account.loginIdentifier).toBe(phone);
		expect(body.household.displayName).toBe('Trần Văn Nông');
		expect(body.household.provinceCode).toBe('01');
		expect(body.household.communeCode).toBe('00004');
		expect((await householdPromise).ok()).toBe(true);

		await expect(page).toHaveURL(/\/home$/);
		await expect(page.getByRole('button', { name: 'Chụp ảnh' })).toBeVisible();
		const { refreshCookie } = await expectSessionCookies(page, context);
		await expectNoSecretsInStorage(page, [
			refreshCookie?.value ?? 'unlikely-refresh-token',
			body.accessToken,
		]);

		const restoreRefresh = page.waitForResponse(
			(response) => isApiResponse(response, '/auth/refresh', 'POST') && response.status() === 200,
		);
		const restoreHousehold = page.waitForResponse(
			(response) => isApiResponse(response, '/households/me', 'GET') && response.status() === 200,
		);
		await page.reload();
		expect((await restoreRefresh).status()).toBe(200);
		expect((await restoreHousehold).status()).toBe(200);
		await expect(page).toHaveURL(/\/home$/);

		const rotated = (await context.cookies(API_COOKIE_URL)).find(
			(cookie) => cookie.name === REFRESH_COOKIE_NAME,
		);
		expect(rotated?.value).toBeTruthy();
		expect(rotated?.value).not.toBe(refreshCookie?.value);
	});

	test('đăng ký trùng số điện thoại hiển thị lỗi backend và không tạo phiên mới', async ({
		page,
		context,
		request,
	}) => {
		const phone = uniquePhone();
		await registerAccount(request, { loginIdentifier: phone, displayName: 'Người Đầu Tiên' });

		await page.goto('/register');
		await fillRegister(page, { name: 'Người Thứ Hai', phone, password: PASSWORD });
		const registerResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/register', 'POST'),
		);
		await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();

		expect((await registerResponse).status()).toBe(409);
		await expect(page.getByRole('alert')).toHaveText(
			'Số điện thoại hoặc email này đã được đăng ký.',
		);
		await expect(page).toHaveURL(/\/register$/);
		await expect(page.getByRole('button', { name: 'Tạo tài khoản', exact: true })).toBeEnabled();
		const cookies = await context.cookies(API_COOKIE_URL);
		expect(cookies.some((cookie) => cookie.name === REFRESH_COOKIE_NAME)).toBe(false);
	});

	test('liên kết Đăng nhập và mạng xã hội trên màn đăng ký', async ({ page }) => {
		await page.goto('/register');
		await page.getByRole('button', { name: 'Tiếp tục với Google' }).click();
		await expect(page.getByRole('status')).toContainText('Đăng ký bằng Google sẽ sớm được hỗ trợ.');
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		await expect(page).toHaveURL(/\/login$/);
	});
});

test.describe('Đăng ký rồi đăng nhập lại', () => {
	test('tài khoản vừa đăng ký ở phiên mới đăng nhập được và dữ liệu hộ khớp', async ({
		browser,
		request,
	}) => {
		const phone = uniquePhone();
		const registered = await registerAccount(request, {
			loginIdentifier: phone,
			displayName: 'Hộ Kiểm Tra',
		});

		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto('/login');
		await fillLogin(page, phone);
		const loginResponse = page.waitForResponse((response) =>
			isApiResponse(response, '/auth/login', 'POST'),
		);
		await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
		const login = await loginResponse;
		expect(login.status()).toBe(200);
		const body = await login.json();
		expect(body.account.accountId).toBe(registered.account.accountId);
		expect(body.household.householdId).toBe(registered.household.householdId);
		expect(body.household.displayName).toBe('Hộ Kiểm Tra');
		await expect(page).toHaveURL(/\/home$/);
		await expectSessionCookies(page, context);
		await expectNoSecretsInStorage(page, [body.accessToken]);
		await context.close();
	});
});
