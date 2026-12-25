import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ActionCheckWizard from '../components/ActionCheckWizard.svelte';
import RuleCheckList from '../components/RuleCheckList.svelte';
import type { ActionCheckVerdict, ProductOption, TargetOption } from '../types';

const targets: TargetOption[] = [
	{ id: 'cai_ngot', name: 'Cải ngọt', subtitle: 'Luống 2', icon: 'trong-trot' },
	{ id: 'bap_cai_l6', name: 'Bắp cải', subtitle: 'Luống 6', icon: 'trong-trot' },
];

const products: ProductOption[] = [
	{
		id: 'abagreen',
		name: 'AbaGreen 3.6EC',
		activeIngredient: 'Abamectin 3.6%',
		dosageHint: '10–12 ml/bình 16 lít',
		withdrawalPeriod: '7 ngày',
		source: 'inventory',
	},
];

const verdictA: ActionCheckVerdict = {
	level: 'A',
	conclusion: 'Phù hợp: phun đúng liều, thời tiết khô ráo trong 24 giờ tới.',
	criteria: [
		{ state: 'pass', text: 'Đúng đối tượng sâu tơ' },
		{ state: 'pass', text: 'Đúng liều khuyến cáo' },
	],
	reasons: [
		{
			code: 'BR-DC-07',
			label: 'Không có điều kiện cứng nào',
			remediation: 'Giữ nguyên liều và thời điểm.',
		},
	],
	safetyWindow: {
		targetName: 'Bắp cải · Luống 6',
		productName: 'AbaGreen 3.6EC',
		activeIngredient: 'Abamectin 3.6%',
		dose: '10 ml/bình',
		lastUsedAt: '15/12 07:30',
		safeAt: '22/12 07:30',
		remainingDays: 7,
		totalDays: 7,
	},
};

const verdictC: ActionCheckVerdict = {
	level: 'C',
	conclusion: 'Không nên phun: còn 3 ngày đến thu hoạch nhưng thuốc cần cách ly 7 ngày.',
	criteria: [{ state: 'fail', text: 'Ngày thu hoạch dự kiến trước ngày an toàn' }],
	alternatives: [
		{
			id: 'chemical',
			title: 'Thuốc cách ly ngắn hơn (neem)',
			tag: 'Hóa học',
			nonChemical: false,
		},
		{
			id: 'bio',
			title: 'Bt-Green WP sinh học',
			detail: 'Không cần cách ly theo nhãn',
			nonChemical: true,
		},
	],
};

describe('ActionCheckWizard', () => {
	it('đi 4 bước: chọn hành động → đối tượng/vật tư/liều → xem lại → gửi Rule Engine', async () => {
		const onActionSelect = vi.fn();
		const onTargetSelect = vi.fn();
		const onProductSelect = vi.fn();
		const onSubmit = vi.fn();
		const { getByRole, getByText, queryByText } = render(ActionCheckWizard, {
			props: {
				targets,
				products,
				recommendedMin: 10,
				recommendedMax: 12,
				recommendedUnit: 'ml/bình',
				onActionSelect,
				onTargetSelect,
				onProductSelect,
				onSubmit,
			},
		});

		await fireEvent.click(getByRole('button', { name: /Phun thuốc/ }));
		expect(onActionSelect).toHaveBeenCalledWith(
			'spray',
			expect.objectContaining({ value: 'spray' }),
		);
		await fireEvent.click(getByRole('button', { name: 'Tiếp tục' }));

		expect(getByText('Chọn cây, đàn hoặc ao')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: /Bắp cải/ }));
		expect(onTargetSelect).toHaveBeenCalledWith(
			'bap_cai_l6',
			expect.objectContaining({ name: 'Bắp cải' }),
		);
		await fireEvent.click(getByRole('button', { name: /AbaGreen/ }));
		expect(onProductSelect).toHaveBeenCalledWith(
			'abagreen',
			expect.objectContaining({ name: 'AbaGreen 3.6EC' }),
		);
		const doseInput = getByRole('spinbutton', { name: 'Liều dự định' });
		await fireEvent.input(doseInput, { target: { value: '15' } });
		expect(getByText('Cao hơn khuyến cáo — nguy cơ tồn dư')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Tiếp tục' }));
		expect(getByText('Xem lại trước khi kiểm tra')).toBeTruthy();
		expect(getByText('Bắp cải')).toBeTruthy();
		expect(getByText('15 ml/bình')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Kiểm tra với AI' }));
		expect(onSubmit).toHaveBeenCalledOnce();
		expect(queryByText('Chưa có kết luận')).toBeNull();
	});

	it('hiển thị cảnh báo thời tiết và dùng khung giờ đề xuất', async () => {
		const onUseSuggestedTime = vi.fn();
		const { getByText, getByRole } = render(ActionCheckWizard, {
			props: {
				step: 2,
				actionValue: 'spray',
				targets,
				products,
				weather: {
					tone: 'caution',
					title: 'Dự báo mưa chiều nay',
					detail: 'Nên phun sáng mai sau khi trời hửng.',
					suggestedTimeLabel: 'Sáng mai 18/12 · 06:00–09:00',
					rainProbability: 80,
					wind: 'Nhẹ 2 m/s',
					temperature: '22°C',
				},
				onUseSuggestedTime,
			},
		});
		expect(getByText('Dự báo mưa chiều nay')).toBeTruthy();
		expect(getByText('Mưa 80%')).toBeTruthy();
		expect(getByText('Gió: Nhẹ 2 m/s')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Dùng khung giờ đề xuất' }));
		expect(onUseSuggestedTime).toHaveBeenCalledOnce();
	});

	it('kết luận A hiển thị mức, lý do và cửa sổ an toàn; xác nhận ghi nhật ký', async () => {
		const onConfirm = vi.fn();
		const onSecondaryAction = vi.fn();
		const { getByText, queryByText, getByRole } = render(ActionCheckWizard, {
			props: {
				step: 4,
				actionValue: 'spray',
				targetValue: 'bap_cai_l6',
				targets,
				products,
				verdict: verdictA,
				onConfirm,
				onSecondaryAction,
			},
		});
		expect(getByText('Phù hợp')).toBeTruthy();
		expect(getByText('Mức A')).toBeTruthy();
		expect(getByText(/phun đúng liều/)).toBeTruthy();
		expect(queryByText('BR-DC-07')).toBeNull();
		expect(getByText(/Hướng khắc phục:/)).toBeTruthy();
		expect(getByText(/22\/12 07:30/)).toBeTruthy();
		expect(getByText(/AbaGreen 3\.6EC/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Xác nhận & ghi nhật ký' }));
		expect(onConfirm).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Đổi thời điểm' }));
		expect(onSecondaryAction).toHaveBeenCalledOnce();
	});

	it('kết luận C ưu tiên phương án không hóa chất trước và cho ghi chú thực hiện dù có cảnh báo', async () => {
		const onConfirm = vi.fn();
		const { getByText, getByRole, container } = render(ActionCheckWizard, {
			props: {
				step: 4,
				verdict: verdictC,
				onConfirm,
			},
		});
		expect(getByText('Không nên')).toBeTruthy();
		expect(getByText('Mức C')).toBeTruthy();
		const text = container.textContent ?? '';
		expect(text.indexOf('Bt-Green WP sinh học')).toBeLessThan(
			text.indexOf('Thuốc cách ly ngắn hơn (neem)'),
		);
		expect(getByText('Ưu tiên · không hóa chất')).toBeTruthy();
		await fireEvent.click(
			getByRole('button', { name: 'Vẫn ghi nhật ký (thực hiện dù có cảnh báo)' }),
		);
		expect(onConfirm).toHaveBeenCalledOnce();
	});

	it('có trạng thái loading, lỗi/thử lại và rỗng ở bước kết luận', async () => {
		const onRetryVerdict = vi.fn();
		const { getByText, getByRole, rerender } = render(ActionCheckWizard, {
			props: { step: 4, verdictLoading: true },
		});
		expect(getByText('Đang đánh giá…')).toBeTruthy();

		await rerender({
			step: 4,
			verdictLoading: false,
			verdictError: 'Rule Engine timeout',
			onRetryVerdict,
		});
		expect(getByText('Chưa lấy được kết luận')).toBeTruthy();
		expect(getByText('Rule Engine timeout')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetryVerdict).toHaveBeenCalledOnce();

		await rerender({ step: 4, verdictError: undefined, verdict: null });
		expect(getByText('Chưa có kết luận')).toBeTruthy();
	});

	it('offline chặn gửi kiểm tra', async () => {
		const onSubmit = vi.fn();
		const { getByText, getByRole } = render(ActionCheckWizard, {
			props: {
				step: 3,
				actionValue: 'water',
				targetValue: 'cai_ngot',
				targets,
				offline: true,
				onSubmit,
			},
		});
		expect(getByText('Chưa có mạng — chưa thể gửi kiểm tra.')).toBeTruthy();
		expect(getByRole('button', { name: 'Kiểm tra với AI' }).hasAttribute('disabled')).toBe(true);
	});
});

describe('RuleCheckList', () => {
	it('hiển thị lý do không kèm mã, hướng khắc phục và trạng thái rỗng/loading/lỗi', async () => {
		const { getByText, queryByText, rerender } = render(RuleCheckList, {
			props: {
				items: [
					{
						code: 'BR-DC-06',
						label: 'Dự báo mưa trong 24h',
						detail: 'Mưa 80% lúc 15:00',
						remediation: 'Lùi sang sáng 18/12.',
						severity: 'warning',
					},
				],
			},
		});
		expect(queryByText('BR-DC-06')).toBeNull();
		expect(getByText('Dự báo mưa trong 24h')).toBeTruthy();
		expect(getByText(/Lùi sang sáng 18\/12\./)).toBeTruthy();

		await rerender({ items: [], loading: false });
		expect(getByText('Chưa có lý do nào được ghi nhận.')).toBeTruthy();

		await rerender({ loading: true });
		expect(getByText('Đang tải lý do…')).toBeTruthy();

		await rerender({ loading: false, error: 'Lỗi tải' });
		expect(getByText('Lỗi tải')).toBeTruthy();
	});
});
