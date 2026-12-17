import { expect, test } from '@playwright/test';

test.describe('Trang trại, nhật ký, lịch, thời tiết & chăn nuôi gà', () => {
	test('việc bón/phun dùng Kiểm tra với AI, ghi nhanh và điều chỉnh nhật ký không xóa cứng', async ({
		page,
	}) => {
		await page.goto('/design-system');
		const taskRegion = page.getByRole('region', { name: 'Trang trại & việc hôm nay mẫu' });
		await taskRegion.scrollIntoViewIfNeeded();

		const fertTask = taskRegion.locator('article', { hasText: 'Bón phân NPK cho cà chua' });
		await expect(fertTask).toBeVisible();
		await expect(
			fertTask.getByRole('button', { name: 'Đánh dấu đã làm: Bón phân NPK cho cà chua' }),
		).toHaveCount(0);
		await fertTask.getByRole('button', { name: 'Kiểm tra với AI' }).click();
		await expect(
			taskRegion.getByText(
				'Đã mở kiểm tra với AI cho: Bón phân NPK cho cà chua — chưa ghi nhật ký.',
			),
		).toBeVisible();

		const waterTask = taskRegion.locator('article', { hasText: 'Tưới cải ngọt' });
		const waterCheck = waterTask.getByRole('button', {
			name: 'Đánh dấu đã làm: Tưới cải ngọt',
		});
		await expect(waterCheck).toBeVisible();
		await waterCheck.click();
		await expect(taskRegion.getByText('Đã làm lúc 15/12 07:45')).toBeVisible();
		await expect(
			taskRegion.getByText('Đã đánh dấu việc thường: Tưới cải ngọt (mẫu Design System).'),
		).toBeVisible();

		const logRegion = page.getByRole('region', { name: 'Nhật ký điều chỉnh & ghi nhanh mẫu' });
		await logRegion.scrollIntoViewIfNeeded();
		await expect(logRegion.getByText('4/4 mục')).toBeVisible();

		await logRegion.getByRole('button', { name: 'Mở ghi nhanh mẫu' }).click();
		const quickDialog = page.getByRole('dialog');
		await expect(quickDialog.getByRole('heading', { name: 'Ghi lại việc vừa làm' })).toBeVisible();
		await quickDialog.getByRole('button', { name: /Phun thuốc/ }).click();
		await expect(
			logRegion.getByText('Đã chuyển Phun thuốc sang kiểm tra với AI — không ghi thẳng nhật ký.'),
		).toBeVisible();
		await expect(logRegion.getByText('4/4 mục')).toBeVisible();

		await logRegion.getByRole('button', { name: 'Mở ghi nhanh mẫu' }).click();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: /Tưới nước/ })
			.click();
		await expect(
			logRegion.getByText('Đã ghi nhật ký: Tưới nước — đang chờ đồng bộ.'),
		).toBeVisible();
		await expect(logRegion.getByText('5/5 mục')).toBeVisible();
		await expect(logRegion.getByText('Tưới nước', { exact: true }).first()).toBeVisible();

		await logRegion.getByRole('button', { name: 'Lọc nguồn giọng nói (mẫu)' }).click();
		await expect(logRegion.getByText('1/5 mục')).toBeVisible();
		await logRegion.getByRole('button', { name: 'Xóa bộ lọc' }).click();
		await expect(logRegion.getByText('5/5 mục')).toBeVisible();

		const sprayRow = logRegion.locator('article', { hasText: 'Phun AbaGreen 3.6EC' }).first();
		await sprayRow.getByRole('button', { name: 'Điều chỉnh' }).click();
		const adjustDialog = page.getByRole('dialog');
		await expect(
			adjustDialog.getByRole('heading', { name: 'Điều chỉnh bản ghi nhật ký' }),
		).toBeVisible();
		await expect(
			adjustDialog.getByText('Không xóa cứng — tạo bản ghi điều chỉnh có lịch sử.'),
		).toBeVisible();
		await adjustDialog.getByLabel(/Giá trị sau điều chỉnh/).fill('12 ml/bình · 2 bình');
		await adjustDialog.getByLabel(/Lý do điều chỉnh/).fill('Nhập nhầm liều đã pha');
		await adjustDialog.getByRole('button', { name: 'Lưu bản điều chỉnh' }).click();

		await expect(
			logRegion.getByText('Đã lưu bản điều chỉnh — bản ghi gốc vẫn được giữ nguyên.'),
		).toBeVisible();
		await expect(logRegion.getByText('Phun AbaGreen 3.6EC', { exact: true })).toBeVisible();
		await expect(logRegion.getByText('Bản điều chỉnh · Phun AbaGreen 3.6EC').first()).toBeVisible();
		await expect(
			logRegion.getByText('Lý do điều chỉnh: Nhập nhầm liều đã pha').first(),
		).toBeVisible();
		await expect(logRegion.getByText('6/6 mục')).toBeVisible();
		await expect(logRegion.getByRole('button', { name: /^Xóa/ })).toHaveCount(0);
	});

	test('sổ đàn gà: biến động theo sự kiện, cân mẫu, tiêm phòng và thu trứng trong ngưng thuốc', async ({
		page,
	}) => {
		await page.goto('/design-system');
		const herdRegion = page.getByRole('region', { name: 'Sổ đàn gà mẫu' });
		await herdRegion.scrollIntoViewIfNeeded();

		await expect(herdRegion.getByText('Đàn gà thả vườn').first()).toBeVisible();
		await expect(herdRegion.getByText('42 con', { exact: true })).toBeVisible();
		await expect(herdRegion.getByText('Ngưng thuốc · còn 14 ngày')).toBeVisible();

		await herdRegion.getByRole('button', { name: 'Ghi biến động' }).click();
		const movementDialog = page.getByRole('dialog');
		await expect(movementDialog.getByRole('heading', { name: 'Ghi biến động đàn' })).toBeVisible();
		await expect(movementDialog.getByText('Số con hiện tại: 42')).toBeVisible();
		await expect(movementDialog.getByText('Không cho sửa trực tiếp tổng số con.')).toBeVisible();
		await movementDialog.getByRole('button', { name: /Chết/ }).click();
		await movementDialog.getByLabel('Số con').fill('2');
		await expect(movementDialog.getByText('Ước tính tồn đàn: 42 → 40')).toBeVisible();
		await movementDialog.getByRole('button', { name: 'Lưu biến động' }).click();
		await expect(
			herdRegion.getByText('Đã ghi biến động: Chết 2 con — tồn đàn mới 40 con.'),
		).toBeVisible();
		await expect(herdRegion.getByText('Biến động đã ghi: 15/12 08:00 · Chết 2 con')).toBeVisible();
		await expect(herdRegion.getByText('40 con', { exact: true })).toBeVisible();

		const weightForm = herdRegion.locator('form[aria-label="Cân mẫu định kỳ"]');
		await weightForm.getByLabel('Số con cân').fill('5');
		await weightForm.getByLabel('Cân nặng trung bình').fill('1.6');
		await weightForm.getByRole('button', { name: 'Lưu kết quả cân' }).click();
		await expect(herdRegion.getByText('Đã lưu cân mẫu: 5 con · 1,6 kg/con.')).toBeVisible();

		const vaccineRow = herdRegion.locator('li', { hasText: 'Newcastle Lasota mũi 2' });
		await vaccineRow.getByRole('button', { name: 'Ghi nhận đã tiêm' }).click();
		const vaccineDialog = page.getByRole('dialog');
		await expect(vaccineDialog.getByRole('heading', { name: 'Ghi nhận tiêm phòng' })).toBeVisible();
		await expect(vaccineDialog.getByLabel(/Tên vắc-xin/)).toHaveValue('Newcastle Lasota mũi 2');
		await vaccineDialog.getByRole('button', { name: 'Lưu mũi tiêm' }).click();
		await expect(
			herdRegion.getByText('Đã lưu mũi tiêm: Newcastle Lasota mũi 2 · Đã tiêm 18/12 07:30.'),
		).toBeVisible();
		await expect(
			herdRegion.locator('li', { hasText: 'Newcastle Lasota mũi 2' }).getByText('Đã làm'),
		).toBeVisible();
		await expect(
			herdRegion
				.locator('li', { hasText: 'Newcastle Lasota mũi 2' })
				.getByText('Đã tiêm 18/12 07:30'),
		).toBeVisible();

		const eggForm = herdRegion.locator('form[aria-label="Thu trứng hằng ngày"]');
		await eggForm.scrollIntoViewIfNeeded();
		await expect(eggForm.getByText('Không nên dùng').first()).toBeVisible();
		await expect(
			eggForm.getByText(/không đưa trứng vào bữa ăn, nên loại bỏ và vẫn ghi nhận/),
		).toBeVisible();
		await eggForm.getByRole('button', { name: 'Lưu lượt thu trứng' }).click();
		await expect(herdRegion.getByText('Đã lưu 8 quả · gắn cờ Không nên dùng (mẫu).')).toBeVisible();

		const overdueRow = herdRegion.locator('li', { hasText: 'Tẩy giun' });
		await overdueRow.getByRole('button', { name: 'Kiểm tra trước khi tiêm' }).click();
		await expect(
			herdRegion.getByText('Đã mở kiểm tra trước khi tiêm cho: Tẩy giun.'),
		).toBeVisible();
	});
});
