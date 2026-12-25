import { expect, test } from '@playwright/test';

test.describe('Kiểm tra trước hành động & an toàn thực phẩm', () => {
	test('đọc nhãn → kiểm tra trước phun → verdict A → ghi nhật ký → đếm ngược cách ly', async ({
		page,
	}) => {
		await page.goto('/design-system');
		const demo = page.getByRole('region', { name: 'Kiểm tra trước hành động mẫu' });
		await demo.scrollIntoViewIfNeeded();
		await expect(demo.getByText('AbaGreen 3.6EC').first()).toBeVisible();

		await demo.getByRole('button', { name: 'Kiểm tra trước khi phun' }).click();
		await expect(demo.getByText('Chọn cây, đàn hoặc ao')).toBeVisible();

		await demo.getByRole('button', { name: /Bắp cải/ }).click();
		const dose = demo.getByRole('spinbutton', { name: 'Liều dự định' });
		await dose.fill('10');
		await expect(demo.getByText('Đúng liều khuyến cáo')).toBeVisible();
		await expect(demo.getByText('Thời tiết thuận lợi')).toBeVisible();

		await demo.getByRole('button', { name: 'Tiếp tục' }).click();
		await expect(demo.getByText('Xem lại trước khi kiểm tra')).toBeVisible();
		await expect(demo.getByText('10 ml/bình')).toBeVisible();

		await demo.getByRole('button', { name: 'Kiểm tra với AI' }).click();
		await expect(demo.getByText('Mức A', { exact: true })).toBeVisible();
		await expect(demo.getByText('Phù hợp', { exact: true }).first()).toBeVisible();
		await expect(demo.getByText('BR-DC-07')).toHaveCount(0);
		await expect(demo.getByText(/22\/12 07:30/).first()).toBeVisible();

		await demo.getByRole('button', { name: 'Xác nhận & ghi nhật ký' }).click();
		await expect(demo.getByText('Đã ghi nhật ký').first()).toBeVisible();
		await expect(demo.getByText('Ngày an toàn sớm nhất').first()).toBeVisible();
		await expect(demo.getByText('ngày nữa').first()).toBeVisible();

		await demo.getByRole('button', { name: 'Nhắc khi hết cách ly' }).click();
		await expect(demo.getByText('Đã đặt nhắc khi hết cách ly').first()).toBeVisible();
	});

	test('kiểm tra trước phun verdict B (mưa) và C (liều cao, ưu tiên phương án không hóa chất)', async ({
		page,
	}) => {
		await page.goto('/design-system');
		const demo = page.getByRole('region', { name: 'Kiểm tra trước hành động mẫu' });
		await demo.scrollIntoViewIfNeeded();

		await demo.getByRole('button', { name: 'Bắt đầu kiểm tra từ đầu (4 bước)' }).click();
		await expect(demo.getByText('Bạn sắp làm việc gì?')).toBeVisible();
		await demo.getByRole('button', { name: /Phun thuốc/ }).click();
		await demo.getByRole('button', { name: 'Tiếp tục' }).click();

		await demo.getByRole('button', { name: /Dưa leo/ }).click();
		await demo.getByRole('button', { name: /AbaGreen/ }).click();
		await demo.getByRole('spinbutton', { name: 'Liều dự định' }).fill('10');
		await expect(demo.getByText('Dự báo mưa 80% chiều nay')).toBeVisible();
		await demo.getByRole('button', { name: 'Dùng khung giờ đề xuất' }).click();
		await demo.getByRole('button', { name: 'Tiếp tục' }).click();
		await demo.getByRole('button', { name: 'Kiểm tra với AI' }).click();

		await expect(demo.getByText('Mức B', { exact: true })).toBeVisible();
		await expect(demo.getByText('Cần cân nhắc', { exact: true })).toBeVisible();
		await expect(demo.getByText('BR-DC-06')).toHaveCount(0);
		await expect(demo.getByText(/nên phun sáng mai/)).toBeVisible();

		await demo.getByRole('button', { name: 'Làm lại mẫu kiểm tra' }).click();
		await demo.getByRole('button', { name: 'Bắt đầu kiểm tra từ đầu (4 bước)' }).click();
		await demo.getByRole('button', { name: /Phun thuốc/ }).click();
		await demo.getByRole('button', { name: 'Tiếp tục' }).click();
		await demo.getByRole('button', { name: /Bắp cải/ }).click();
		await demo.getByRole('button', { name: /AbaGreen/ }).click();
		await demo.getByRole('spinbutton', { name: 'Liều dự định' }).fill('15');
		await expect(demo.getByText('Cao hơn khuyến cáo — nguy cơ tồn dư')).toBeVisible();
		await demo.getByRole('button', { name: 'Tiếp tục' }).click();
		await demo.getByRole('button', { name: 'Kiểm tra với AI' }).click();

		await expect(demo.getByText('Mức C', { exact: true })).toBeVisible();
		await expect(demo.getByText('Không nên', { exact: true })).toBeVisible();
		await expect(demo.getByText('Ưu tiên · không hóa chất').first()).toBeVisible();
		await expect(
			demo.getByRole('button', { name: 'Vẫn ghi nhật ký (thực hiện dù có cảnh báo)' }),
		).toBeVisible();
		const text = await demo.innerText();
		expect(text.indexOf('Bt-Green WP sinh học')).toBeGreaterThan(-1);
		expect(text.indexOf('Bt-Green WP sinh học')).toBeLessThan(
			text.indexOf('Thuốc cách ly ngắn hơn'),
		);
	});

	test('kiểm tra trước thu hoạch An toàn / Cần chú ý / Chưa nên và ghi nhận thu hoạch', async ({
		page,
	}) => {
		await page.goto('/design-system');
		const demo = page.getByRole('region', { name: 'Kiểm tra trước thu hoạch mẫu' });
		await demo.scrollIntoViewIfNeeded();

		await expect(demo.getByText('Mức A', { exact: true })).toBeVisible();
		await expect(demo.getByText('Nhật ký vụ này đầy đủ 95%')).toBeVisible();
		await expect(demo.getByText(/không thay thế xét nghiệm dư lượng/)).toBeVisible();

		await demo.getByRole('button', { name: 'Mẫu Cần chú ý' }).click();
		await expect(demo.getByText('Mức B', { exact: true })).toBeVisible();
		await expect(demo.getByText('Nhật ký vụ này đầy đủ 80%')).toBeVisible();
		await expect(demo.getByText('Người lớn dùng được từ 15/12').first()).toBeVisible();
		await expect(demo.getByText('Trẻ nhỏ, Người cao tuổi dùng từ 17/12')).toBeVisible();
		await expect(demo.getByRole('button', { name: 'Hái cho người lớn & ghi nhận' })).toBeVisible();
		await demo.getByRole('button', { name: 'Nhắc tôi ngày 17/12' }).click();
		await expect(demo.getByText(/Đã đặt nhắc ngày an toàn cho Rau muống/)).toBeVisible();

		await demo.getByRole('button', { name: 'Mẫu Chưa nên' }).click();
		await expect(demo.getByText('Mức C', { exact: true })).toBeVisible();
		await expect(demo.getByText('Chưa nên thu hoạch', { exact: true })).toBeVisible();
		await expect(demo.getByText(/không loại bỏ hết thuốc đã ngấm/)).toBeVisible();
		await expect(demo.getByRole('button', { name: 'Nhắc tôi ngày an toàn' })).toBeVisible();
		await expect(demo.getByRole('button', { name: 'Hái cho người lớn & ghi nhận' })).toHaveCount(0);

		await demo.getByRole('button', { name: 'Mẫu An toàn' }).click();
		await demo.getByRole('button', { name: 'Ghi nhận thu hoạch' }).click();
		await demo.getByRole('spinbutton', { name: 'Sản lượng' }).fill('12');
		await demo.getByRole('button', { name: 'Khá' }).click();
		await demo.getByRole('button', { name: 'Gia đình' }).click();
		await demo.getByRole('button', { name: 'Lưu thu hoạch' }).click();
		await expect(demo.getByText('Đã lưu lượt thu hoạch mẫu')).toBeVisible();
		await expect(demo.getByText(/12 kg/)).toBeVisible();
	});

	test('cảnh báo đỏ nghi dịch trước phân tích ảnh, không hiển thị phác đồ điều trị', async ({
		page,
	}) => {
		await page.goto('/design-system');
		const demo = page.getByRole('region', { name: 'Cảnh báo đỏ & bộ câu hỏi triệu chứng mẫu' });
		await demo.scrollIntoViewIfNeeded();

		await demo.getByRole('spinbutton', { name: 'Số con đang có dấu hiệu bệnh' }).fill('8');
		await demo.getByRole('spinbutton', { name: 'Số con chết trong 24 giờ qua' }).fill('5');
		const choose = async (group: string, option: string) => {
			await demo
				.getByRole('group', { name: group })
				.getByRole('button', { name: option, exact: true })
				.click();
		};
		await choose('Ăn uống của đàn', 'Bỏ ăn');
		await choose('Hô hấp', 'Thở gấp / ngáp');
		await choose('Phân', 'Trắng / xanh');
		await choose('Mào / da', 'Xuất huyết');
		await choose('Ngày tuổi', '3–8 tuần');
		await choose('Vắc-xin đã tiêm', 'Chưa tiêm');

		await demo.getByRole('button', { name: 'Kiểm tra triệu chứng' }).click();
		await expect(demo.getByRole('alert').first()).toBeVisible();
		await expect(demo.getByText('Cảnh báo đỏ — nghi bệnh nguy hiểm')).toBeVisible();
		await expect(demo.getByText(/Đã dừng phân tích ảnh/)).toBeVisible();

		await demo.getByRole('button', { name: 'Xem hướng dẫn xử lý' }).click();
		await expect(page.getByRole('heading', { name: 'Cảnh báo đỏ nghi dịch bệnh' })).toBeVisible();
		await expect(page.getByText(/Cách ly con bệnh/)).toBeVisible();
		await expect(page.getByText(/Không bán, không giết mổ/)).toBeVisible();
		await expect(page.getByText(/chôn với vôi bột/)).toBeVisible();
		await expect(page.getByText(/Gọi thú y xã\/tỉnh ngay/)).toBeVisible();
		const callLink = page.getByRole('dialog').getByRole('link', { name: /Gọi 0901234567/ });
		await expect(callLink).toHaveAttribute('href', 'tel:0901234567');
		await expect(page.getByText(/phác đồ/i)).toHaveCount(0);
		await expect(page.getByText(/kháng sinh/i)).toHaveCount(0);

		await page.getByRole('button', { name: 'Ghi vào sổ đàn' }).click();
		await expect(demo.getByText(/Đã ghi sự kiện nghi dịch vào sổ đàn/)).toBeVisible();
	});
});
