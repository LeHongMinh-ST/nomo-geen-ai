import { expect, test } from '@playwright/test';

test.describe('Home dashboard', () => {
	test('hiển thị thời tiết, câu hỏi gợi ý, lọc tin tức và điều hướng giọng nói', async ({
		page,
	}) => {
		await page.goto('/home');
		await expect(page.getByRole('heading', { level: 1, name: /Chào buổi sáng/ })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Thời tiết hôm nay' })).toBeVisible();
		await expect(page.getByText('Nắng nhẹ · Độ ẩm 75%')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Chụp ảnh', exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Hỏi bằng giọng nói' })).toHaveCount(0);

		await page.getByRole('button', { name: 'Kỹ thuật', exact: true }).click();
		await expect(page.getByText('Phòng sâu tơ trên rau cải mùa đông')).toBeVisible();
		await expect(page.getByText('Giá bắp cải chợ Đông Anh tăng trước Tết')).toHaveCount(0);

		await page.getByRole('button', { name: 'Mới nhất', exact: true }).click();
		await page.getByRole('link', { name: 'Nói', exact: true }).click();
		await expect(page).toHaveURL(/\/voice$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Nói với NomoGreen' })).toBeVisible();
	});

	test('câu hỏi gợi ý mở màn nói chuyện và trả lời sau khi dừng nói', async ({ page }) => {
		await page.goto('/home');
		await page.getByRole('link', { name: 'Lá cà chua bị vàng là sao?' }).click();
		await expect(page).toHaveURL(/\/voice\?q=/);
		await expect(page.getByText('Đang nghe cô nói…')).toBeVisible();

		await page.getByRole('button', { name: 'Dừng ghi âm và gửi' }).click();
		await expect(page.getByText(/Lá cà chua vàng thường do/)).toBeVisible();
		await page.getByRole('button', { name: 'Về trang chủ' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});
});

test.describe('Voice log', () => {
	test('ghi nhật ký bằng giọng nói có xác nhận trước khi lưu', async ({ page }) => {
		await page.goto('/voice');
		await expect(
			page.getByText('“Sáng nay tôi phun AbaGreen cho luống bắp cải, hết một bình 16 lít”'),
		).toBeVisible();

		await page.getByRole('button', { name: 'Dừng ghi âm và gửi' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		await expect(page.getByText('Tên: Luống bắp cải')).toBeVisible();

		await page.getByRole('button', { name: 'Đúng, lưu' }).click();
		await expect(page.getByRole('heading', { name: 'Đã lưu vào nhật ký' })).toBeVisible();
		await page.getByRole('button', { name: 'Về trang chủ' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});

	test('gõ chữ thay vì nói vẫn tạo nhật ký', async ({ page }) => {
		await page.goto('/voice');
		await page.getByRole('button', { name: 'Gõ chữ thay vì nói' }).click();
		await page
			.getByRole('textbox', { name: 'Nhập điều cô muốn nói' })
			.fill('Chiều nay tôi tưới rau muống');
		await page.getByRole('button', { name: 'Gửi nội dung' }).click();
		await expect(page.getByRole('heading', { name: 'Em sẽ lưu' })).toBeVisible();
		await expect(page.getByText(/Sự kiện: Tưới/)).toBeVisible();
	});
});

test.describe('Voice setup', () => {
	test('trả lời 4 câu bằng giọng nói mẫu rồi xem tóm tắt và vào trang chủ', async ({ page }) => {
		await page.goto('/setup');
		await expect(
			page.getByRole('heading', { level: 1, name: 'Thiết lập bằng giọng nói' }),
		).toBeVisible();
		await expect(page.getByText('Câu 1/4 · Chỉ cần nói, NomoGreen tự ghi')).toBeVisible();

		for (let step = 1; step <= 4; step += 1) {
			await page.getByRole('button', { name: 'Bấm để trả lời bằng giọng nói' }).click();
			await expect(page.getByText('Đang nghe cô nói… bấm để dừng')).toBeVisible();
			await page.getByRole('button', { name: 'Dừng và ghi câu trả lời' }).click();
			if (step < 4) {
				await expect(
					page.getByText(`Câu ${step + 1}/4 · Chỉ cần nói, NomoGreen tự ghi`),
				).toBeVisible();
			}
		}

		await expect(page).toHaveURL(/\/setup\/done$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Xong rồi, cô Lan!' })).toBeVisible();
		await expect(page.getByText('Xã Uy Nỗ, Đông Anh')).toBeVisible();
		await expect(page.getByText('Vườn rau khoảng 1/3 sào')).toBeVisible();
		await expect(page.getByText('Gà ta · 30 con')).toBeVisible();
		await expect(page.getByText('Ao cá')).toBeVisible();

		await page.getByRole('button', { name: 'Vào trang chủ' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});

	test('gõ chữ câu trả lời và Bỏ qua quay về trang chủ', async ({ page }) => {
		await page.goto('/setup');
		await page.getByRole('button', { name: 'Bỏ qua' }).click();
		await expect(page).toHaveURL(/\/home$/);

		await page.goto('/setup');
		await page.getByRole('button', { name: 'Gõ chữ thay vì nói' }).click();
		await page.getByRole('textbox', { name: 'Nhập câu trả lời' }).fill('Thôn 1, Mê Linh, Hà Nội');
		await page.getByRole('button', { name: 'Gửi câu trả lời' }).click();
		await expect(page.getByText('Câu 2/4 · Chỉ cần nói, NomoGreen tự ghi')).toBeVisible();
		await expect(page.getByText('Thôn 1, Mê Linh, Hà Nội').first()).toBeVisible();
	});
});
