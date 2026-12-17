import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DoseInput from '../components/DoseInput.svelte';

const units = [
	{ value: 'ml/bình', label: 'ml/bình', factorToBase: 1 },
	{ value: 'lít/bình', label: 'lít/bình', factorToBase: 1000 },
];

describe('DoseInput', () => {
	it('cảnh báo đúng/cao/thấp ngay khi nhập kèm khuyến cáo', async () => {
		const onchange = vi.fn();
		const { getByRole, getByText, rerender } = render(DoseInput, {
			props: {
				value: 10,
				unit: 'ml/bình',
				units,
				recommendedMin: 10,
				recommendedMax: 12,
				recommendedUnit: 'ml/bình',
				onchange,
			},
		});
		expect(getByText('Khuyến cáo: 10–12 ml/bình')).toBeTruthy();
		expect(getByText('Đúng liều khuyến cáo')).toBeTruthy();

		await rerender({
			value: 15,
			unit: 'ml/bình',
			units,
			recommendedMin: 10,
			recommendedMax: 12,
			recommendedUnit: 'ml/bình',
			onchange,
		});
		expect(getByText('Cao hơn khuyến cáo — nguy cơ tồn dư')).toBeTruthy();

		await rerender({
			value: 5,
			unit: 'ml/bình',
			units,
			recommendedMin: 10,
			recommendedMax: 12,
			recommendedUnit: 'ml/bình',
			onchange,
		});
		expect(getByText('Thấp hơn khuyến cáo — có thể không hiệu quả')).toBeTruthy();

		const input = getByRole('spinbutton', { name: 'Liều dự định' });
		await fireEvent.input(input, { target: { value: '11' } });
		expect(onchange).toHaveBeenCalled();
		expect(onchange.mock.calls.at(-1)?.[0]).toMatchObject({
			value: 11,
			unit: 'ml/bình',
			status: 'ok',
		});
	});

	it('quy đổi đơn vị trước khi so khuyến cáo', () => {
		const { getByText } = render(DoseInput, {
			props: {
				value: 0.011,
				unit: 'lít/bình',
				units,
				recommendedMin: 10,
				recommendedMax: 12,
				recommendedUnit: 'ml/bình',
			},
		});
		expect(getByText('Đúng liều khuyến cáo')).toBeTruthy();
	});
});
