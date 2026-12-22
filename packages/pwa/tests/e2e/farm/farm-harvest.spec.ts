import { expect, test } from '@playwright/test';
import { API_BASE_URL, isApiResponse, registerAccount, uniqueEmail } from '../helpers';

test('trồng → lịch → thu hoạch bằng lời và bằng form → sản lượng, chất lượng, kết thúc vụ', async ({
	page,
	request,
}) => {
	const loginIdentifier = uniqueEmail('harvest');
	const { accessToken } = await registerAccount(request, { loginIdentifier });
	const headers = { authorization: `Bearer ${accessToken}` };
	const say = async (text: string) => {
		const turn = await (
			await request.post(`${API_BASE_URL}/assistant/messages`, {
				headers,
				data: { text, modality: 'TEXT' },
			})
		).json();
		const url = `${API_BASE_URL}/capture/sessions/${turn.captureSessionId}`;
		const { draftVersion } = await (await request.get(url, { headers })).json();
		const saved = await request.post(`${url}/confirm`, {
			headers,
			data: { draftVersion, idempotencyKey: `harvest-${turn.captureSessionId}` },
		});
		expect(saved.status(), await saved.text()).toBe(201);
	};
	await say('Hôm nay trồng 1 luống cải ngọt 20 m2');
	await say('Tạo lịch chăm sóc cho cải ngọt');
	await say('Hôm nay hái 5 kg cải ngọt loại tốt');

	await page.goto('/login');
	await page
		.getByLabel(/Email|điện thoại/i)
		.first()
		.fill(loginIdentifier);
	await page.getByLabel('Mật khẩu', { exact: true }).first().fill('MatKhau123');
	await page
		.getByRole('button', { name: /Đăng nhập/ })
		.first()
		.click();
	await page.waitForURL((url) => !url.pathname.includes('login'));
	await page.goto('/farm?view=plan');
	await expect(page.getByText('Giai đoạn: Gieo trồng')).toBeVisible();
	await page.goto('/farm');
	await page.getByRole('button', { name: '5 kg Đã thu' }).click();
	await expect(page.getByText('1 lần thu · Năng suất 0,25 kg/m²')).toBeVisible();
	await expect(page.getByText('Chưa đủ dữ liệu an toàn')).toBeVisible();

	await page.getByRole('button', { name: 'Ghi thu hoạch' }).click();
	const form = page.getByRole('dialog');
	await form.getByLabel('Sản lượng').first().fill('3');
	await form.getByText('Khá', { exact: true }).click();
	await form.getByText('Gia đình', { exact: true }).click();
	await form.getByRole('switch').click();
	const saved = page.waitForResponse((r) => isApiResponse(r, '/capture/harvests', 'POST'));
	await form.getByRole('button', { name: 'Lưu thu hoạch' }).click();
	expect((await saved).status()).toBe(201);

	await expect(page.getByText('2 lần thu · Năng suất 0,4 kg/m²')).toBeVisible();
	await expect(page.getByText('Khá: 1')).toBeVisible();
	await expect(page.getByText('Tốt: 1')).toBeVisible();
	await page.goto('/farm?view=plan');
	await expect(page.getByText('Chưa có kế hoạch chăm sóc đang chạy')).toBeVisible();
});
