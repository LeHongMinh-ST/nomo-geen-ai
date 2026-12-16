import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import NumberUnitInput from '../NumberUnitInput.svelte';

describe('NumberUnitInput', () => {
	it('quy đổi đơn vị sào Bắc Bộ sang m² và phát onchange', async () => {
		const onchange = vi.fn();
		const { getByRole, getByText } = render(NumberUnitInput, {
			props: {
				label: 'Diện tích',
				value: 0.5,
				unit: 'sào',
				units: [
					{ value: 'm²', label: 'm²', factorToBase: 1 },
					{ value: 'sào', label: 'sào', factorToBase: 360 },
				],
				baseUnit: 'm²',
				onchange,
			},
		});

		expect(getByText('≈ 180 m²')).toBeTruthy();
		const input = getByRole('spinbutton', { name: 'Diện tích' });
		await fireEvent.input(input, { target: { value: '2' } });
		expect(onchange).toHaveBeenCalledWith(2, 'sào', 720);
		expect(getByText('≈ 720 m²')).toBeTruthy();
	});

	it('hiển thị trạng thái cảnh báo liều và badge ước tính', () => {
		const { getByText } = render(NumberUnitInput, {
			props: {
				label: 'Liều dùng',
				value: 12,
				unit: 'ml',
				units: [{ value: 'ml', label: 'ml', factorToBase: 1 }],
				approx: true,
				status: 'warn',
				statusMessage: 'Cao hơn khuyến cáo',
			},
		});

		expect(getByText('~')).toBeTruthy();
		expect(getByText('Cao hơn khuyến cáo')).toBeTruthy();
	});
});
