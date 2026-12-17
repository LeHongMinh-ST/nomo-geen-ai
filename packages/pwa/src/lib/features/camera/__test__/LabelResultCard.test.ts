import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import LabelFactRow from '../components/LabelFactRow.svelte';
import LabelResultCard from '../components/LabelResultCard.svelte';
import UnknownProductNotice from '../components/UnknownProductNotice.svelte';
import type { LabelProductData } from '../types';

const label: LabelProductData = {
	productName: 'AbaGreen 3.6EC',
	productType: 'Thuốc trừ sâu',
	activeIngredient: 'Abamectin',
	concentration: '3.6% (36 g/lít)',
	toxicityClass: 'Nhóm độc II',
	targets: 'Sâu tơ, sâu xanh trên rau ăn lá',
	dosage: '10 ml/bình 16 lít',
	withdrawalPeriod: '7 ngày',
	animalWithdrawal: 'Không dùng cho gà đang đẻ',
	beeFishToxicity: 'Độc với ong và cá',
	protection: 'Khẩu trang, găng tay, kính, áo dài tay',
	expiryDate: '12/2027',
	compatibleCrops: 'Cải ngọt, cải xanh',
	incompatibleCrops: 'Không dùng cho cây đang ra hoa',
	plainExplanation:
		'Pha 1 nắp chai (10 ml) cho 1 bình 16 lít, phun sáng sớm hoặc chiều mát. Sau khi phun phải chờ đủ 7 ngày mới hái rau cho cả nhà ăn.',
	ocrConfidence: 98,
	legible: true,
	catalogMatched: true,
};

describe('LabelResultCard', () => {
	it('hiển thị OCR confidence, đủ thông tin nhãn, giải thích bình dân và các CTA', async () => {
		const onEdit = vi.fn();
		const onCheckBeforeSpray = vi.fn();
		const onRetake = vi.fn();
		const { getByText, getAllByText, getByRole, queryByText } = render(LabelResultCard, {
			props: { result: label, onEdit, onCheckBeforeSpray, onRetake },
		});

		expect(getAllByText('AbaGreen 3.6EC').length).toBeGreaterThan(0);
		expect(getByText('AI đọc rõ 98%')).toBeTruthy();
		expect(getByText('Abamectin')).toBeTruthy();
		expect(getByText('3.6% (36 g/lít)')).toBeTruthy();
		expect(getByText('Nhóm độc II')).toBeTruthy();
		expect(getByText('10 ml/bình 16 lít')).toBeTruthy();
		expect(getByText('7 ngày')).toBeTruthy();
		expect(getByText('Không dùng cho gà đang đẻ')).toBeTruthy();
		expect(getByText('Độc với ong và cá')).toBeTruthy();
		expect(getByText('Khẩu trang, găng tay, kính, áo dài tay')).toBeTruthy();
		expect(getByText('12/2027')).toBeTruthy();
		expect(getByText(/Pha 1 nắp chai \(10 ml\)/)).toBeTruthy();
		expect(getByText('Giải thích dễ hiểu')).toBeTruthy();
		expect(queryByText('Tối đa mức B')).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Sửa thông tin' }));
		await fireEvent.click(getByRole('button', { name: 'Kiểm tra trước khi phun' }));
		await fireEvent.click(getByRole('button', { name: 'Chụp lại nhãn' }));
		expect(onEdit).toHaveBeenCalledOnce();
		expect(onCheckBeforeSpray).toHaveBeenCalledOnce();
		expect(onRetake).toHaveBeenCalledOnce();
	});

	it('OCR thấp hoặc không đọc rõ hoặc không có CSDL thì tối đa mức B, không kết luận An toàn', async () => {
		const { getByText, queryByText, rerender } = render(LabelResultCard, {
			props: { result: { ...label, ocrConfidence: 55 } },
		});

		expect(getByText('AI đọc rõ 55%')).toBeTruthy();
		expect(getByText('AI đọc chưa chắc chắn')).toBeTruthy();
		expect(getByText('Tối đa mức B')).toBeTruthy();
		expect(getByText(/Kết quả kiểm tra tối đa mức B/)).toBeTruthy();
		expect(queryByText('An toàn')).toBeNull();
		expect(queryByText(/^Mức A$/)).toBeNull();

		await rerender({ result: { ...label, legible: false } });
		expect(getByText('Không đọc rõ nhãn')).toBeTruthy();
		expect(getByText('Chưa đọc rõ nhãn')).toBeTruthy();
		expect(getByText('Tối đa mức B')).toBeTruthy();
		expect(queryByText('An toàn')).toBeNull();

		await rerender({ result: { ...label, catalogMatched: false } });
		expect(getByText('Sản phẩm chưa có trong CSDL')).toBeTruthy();
		expect(getByText('Tối đa mức B')).toBeTruthy();
		expect(getByText(/không được kết luận ở mức A/)).toBeTruthy();
		expect(queryByText('An toàn')).toBeNull();
	});

	it('trường thiếu hiển thị Chưa có thông tin, không bịa nội dung', () => {
		const { getAllByText, getByText } = render(LabelResultCard, {
			props: {
				result: {
					productName: 'Phân bón NPK',
					ocrConfidence: 95,
					legible: true,
					catalogMatched: true,
				},
			},
		});
		expect(getAllByText('Chưa có thông tin').length).toBeGreaterThan(3);
		expect(getByText('Chưa có giải thích dễ hiểu cho nhãn này.')).toBeTruthy();
	});

	it('có trạng thái loading, lỗi/thử lại và rỗng', async () => {
		const { getByText, getByRole, rerender } = render(LabelResultCard, {
			props: { loading: true },
		});
		expect(getByText('Đang đọc nhãn…')).toBeTruthy();
		expect(getByRole('status')).toBeTruthy();

		const onRetry = vi.fn();
		const onRetake = vi.fn();
		await rerender({ loading: false, error: 'Ảnh quá mờ', onRetry, onRetake });
		expect(getByText('Chưa đọc được nhãn')).toBeTruthy();
		expect(getByText('Ảnh quá mờ')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({ error: undefined, result: null, onRetry: undefined, onRetake });
		expect(getByText('Chưa có kết quả đọc nhãn')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Chụp lại nhãn' }));
		expect(onRetake).toHaveBeenCalledOnce();
	});
});

describe('LabelFactRow & UnknownProductNotice', () => {
	it('LabelFactRow hiển thị giá trị hoặc missingText', () => {
		const { getByText } = render(LabelFactRow, {
			props: { label: 'Hoạt chất', value: '  ' },
		});
		expect(getByText('Hoạt chất')).toBeTruthy();
		expect(getByText('Chưa có thông tin')).toBeTruthy();
	});

	it('UnknownProductNotice đủ 3 biến thể đều nêu tối đa mức B', () => {
		const { getByText, rerender } = render(UnknownProductNotice, {
			props: { variant: 'unclear' },
		});
		expect(getByText('Không đọc rõ nhãn')).toBeTruthy();
		expect(getByText('Tối đa mức B')).toBeTruthy();

		rerender({ variant: 'no-catalog' });
		expect(getByText('Sản phẩm chưa có trong CSDL')).toBeTruthy();
		expect(getByText('Tối đa mức B')).toBeTruthy();

		rerender({ variant: 'low-confidence' });
		expect(getByText('AI đọc chưa chắc chắn')).toBeTruthy();
		expect(getByText('Tối đa mức B')).toBeTruthy();
	});
});
