import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Checkbox from '../Checkbox.svelte';
import Radio from '../Radio.svelte';
import Switch from '../Switch.svelte';
import WizardStepper from '../WizardStepper.svelte';

describe('Form controls', () => {
	it('Checkbox/Radio/Switch hiển thị lỗi, required và aria-invalid', async () => {
		const oncheck = vi.fn();
		const checkbox = render(Checkbox, {
			props: {
				label: 'Đã đọc hướng dẫn',
				required: true,
				error: 'Cần xác nhận',
				onchange: oncheck,
			},
		});
		const checkInput = checkbox.getByRole('checkbox');
		expect(checkInput.getAttribute('aria-invalid')).toBe('true');
		expect(checkbox.getByText('Cần xác nhận')).toBeTruthy();
		await fireEvent.click(checkInput);
		expect(oncheck).toHaveBeenCalledWith(true);

		const radio = render(Radio, {
			props: { label: 'Chọn A', value: 'a', checked: false, required: true, error: 'Chọn một mục' },
		});
		expect(radio.getByRole('radio').getAttribute('aria-invalid')).toBe('true');
		expect(radio.getByText('Chọn một mục')).toBeTruthy();

		const switchControl = render(Switch, {
			props: { label: 'Tự bỏ qua khi mưa', error: 'Không thể bật' },
		});
		const switchButton = switchControl.getByRole('switch');
		expect(switchButton.getAttribute('aria-invalid')).toBe('true');
		expect(switchControl.getByText('Không thể bật')).toBeTruthy();
	});
});

describe('WizardStepper', () => {
	it('hiển thị bước hiện tại/tổng và phát sự kiện quay lại/bỏ qua', async () => {
		const onBack = vi.fn();
		const onSkip = vi.fn();
		const { getByText, getByRole } = render(WizardStepper, {
			props: {
				steps: [
					{ value: 'location', label: 'Vị trí' },
					{ value: 'species', label: 'Cây/con', optional: true },
					{ value: 'goal', label: 'Mục tiêu' },
				],
				current: 1,
				onBack,
				onSkip,
			},
		});

		expect(getByText('Bước 2/3')).toBeTruthy();
		expect(getByText('Có thể bỏ qua')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Quay lại' }));
		await fireEvent.click(getByRole('button', { name: 'Bỏ qua' }));
		expect(onBack).toHaveBeenCalledOnce();
		expect(onSkip).toHaveBeenCalledOnce();
	});
});
