import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DiagnosisResultCard from '../components/DiagnosisResultCard.svelte';
import IpmPlanList from '../components/IpmPlanList.svelte';
import PossibilityList from '../components/PossibilityList.svelte';
import type { DiagnosisResult } from '../types';

const result: DiagnosisResult = {
	name: 'Sâu tơ',
	scientificName: 'Plutella xylostella',
	confidence: 86,
	severity: 'medium',
	spreadSpeed: 'Nhanh nếu trời khô',
	symptoms: ['Lá bị ăn thủng thành lỗ nhỏ', 'Có sâu nhỏ màu xanh ở mặt dưới lá'],
	possibilities: [
		{ name: 'Đốm vòng', scientificName: 'Alternaria brassicae', confidence: 41 },
		{ name: 'Đốm lá', scientificName: 'Xanthomonas campestris', confidence: 18 },
	],
	measures: [
		{
			id: 'chem',
			category: 'chemical',
			title: 'Chỉ dùng khi mật độ sâu vượt ngưỡng',
			detail: 'Theo hướng dẫn của cán bộ khuyến nông.',
		},
		{
			id: 'bio',
			category: 'biological',
			title: 'Phun chế phẩm Bt theo nhãn sản phẩm',
			detail: 'Phun chiều mát, đúng liều trên nhãn.',
		},
		{
			id: 'cultural',
			category: 'cultural',
			title: 'Ngắt bỏ lá bị sâu và vệ sinh luống',
			detail: 'Thu gom lá bệnh ra khỏi vườn.',
		},
	],
};

describe('DiagnosisResultCard', () => {
	it('hiển thị tên bệnh, khoa học, tin cậy, nghiêm trọng, dấu hiệu, kết quả khác và IPM đúng thứ tự', async () => {
		const onCheckBeforeSpray = vi.fn();
		const onSaveLog = vi.fn();
		const onAskExpert = vi.fn();
		const onRetake = vi.fn();
		const { getByText, getAllByText, getByRole, queryByText, container } = render(
			DiagnosisResultCard,
			{
				props: { result, onCheckBeforeSpray, onSaveLog, onAskExpert, onRetake },
			},
		);

		expect(getByText('Sâu tơ')).toBeTruthy();
		expect(getByText('Plutella xylostella')).toBeTruthy();
		expect(getByText('Tin cậy 86%')).toBeTruthy();
		expect(getAllByText('Trung bình').length).toBeGreaterThan(0);
		expect(getByText(/Nhanh nếu trời khô/)).toBeTruthy();
		expect(getByText('Lá bị ăn thủng thành lỗ nhỏ')).toBeTruthy();
		expect(getByText('Đốm vòng')).toBeTruthy();
		expect(getByText('41%')).toBeTruthy();
		expect(getByText(/Kết quả từ AI mang tính tham khảo/)).toBeTruthy();

		const text = container.textContent ?? '';
		const culturalIndex = text.indexOf('Canh tác / thủ công');
		const biologicalIndex = text.indexOf('Sinh học');
		const chemicalIndex = text.indexOf('Hóa học (nếu cần)');
		expect(culturalIndex).toBeGreaterThan(-1);
		expect(biologicalIndex).toBeGreaterThan(culturalIndex);
		expect(chemicalIndex).toBeGreaterThan(biologicalIndex);

		// Không bịa hoạt chất/liều khi dữ liệu cha không cung cấp.
		expect(queryByText(/Hoạt chất:/)).toBeNull();
		expect(queryByText(/Liều:/)).toBeNull();
		expect(getByText(/Chỉ dùng sản phẩm có nhãn được phép/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Kiểm tra trước khi phun' }));
		await fireEvent.click(getByRole('button', { name: 'Lưu vào nhật ký' }));
		await fireEvent.click(getByRole('button', { name: 'Hỏi chuyên gia' }));
		await fireEvent.click(getByRole('button', { name: 'Chụp lại ảnh' }));
		expect(onCheckBeforeSpray).toHaveBeenCalledOnce();
		expect(onSaveLog).toHaveBeenCalledOnce();
		expect(onAskExpert).toHaveBeenCalledOnce();
		expect(onRetake).toHaveBeenCalledOnce();
	});

	it('hiển thị cảnh báo tin cậy thấp, đã lưu kèm hoàn tác', async () => {
		const onUndo = vi.fn();
		const { getByText, getAllByText, getByRole, queryByRole } = render(DiagnosisResultCard, {
			props: {
				result: { ...result, confidence: 48, lowConfidence: true, severity: 'high' },
				saved: true,
				onSaveLog: vi.fn(),
				onUndo,
			},
		});

		expect(getByText('AI chưa chắc chắn')).toBeTruthy();
		expect(getByText('Tin cậy 48%')).toBeTruthy();
		expect(getAllByText('Nghiêm trọng').length).toBeGreaterThan(0);
		expect(getByText('Đã ghi kết quả vào nhật ký')).toBeTruthy();
		expect(queryByRole('button', { name: 'Lưu vào nhật ký' })).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Hoàn tác' }));
		expect(onUndo).toHaveBeenCalledOnce();
	});

	it('có trạng thái loading, lỗi/thử lại và rỗng', async () => {
		const { getByText, getByRole, rerender } = render(DiagnosisResultCard, {
			props: { loading: true },
		});
		expect(getByText('Đang tải kết quả chẩn đoán…')).toBeTruthy();
		expect(getByRole('status')).toBeTruthy();

		const onRetry = vi.fn();
		await rerender({ loading: false, error: 'Mạng yếu', onRetry });
		expect(getByText('Mạng yếu')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		const onRetake = vi.fn();
		await rerender({ error: undefined, result: null, onRetry: undefined, onRetake });
		expect(getByText('Chưa có kết quả chẩn đoán')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Chụp lại ảnh' }));
		expect(onRetake).toHaveBeenCalledOnce();
	});
});

describe('IpmPlanList & PossibilityList', () => {
	it('IPM giữ thứ tự canh tác → sinh học → hóa học dù input đảo thứ tự', () => {
		const { container } = render(IpmPlanList, { props: { measures: result.measures } });
		const text = container.textContent ?? '';
		expect(text.indexOf('Canh tác / thủ công')).toBeLessThan(text.indexOf('Sinh học'));
		expect(text.indexOf('Sinh học')).toBeLessThan(text.indexOf('Hóa học (nếu cần)'));
	});

	it('IPM rỗng và PossibilityList rỗng có empty state; PossibilityList chọn được', async () => {
		const { getByText } = render(IpmPlanList, { props: { measures: [] } });
		expect(getByText('Chưa có biện pháp đề xuất.')).toBeTruthy();

		const onSelect = vi.fn();
		const { getByRole, getByText: getByText2 } = render(PossibilityList, {
			props: {
				items: [{ name: 'Đốm lá', confidence: 25 }],
				onSelect,
			},
		});
		await fireEvent.click(getByRole('button'));
		expect(onSelect).toHaveBeenCalledWith({ name: 'Đốm lá', confidence: 25 });
		expect(getByText2('25%')).toBeTruthy();
	});
});
