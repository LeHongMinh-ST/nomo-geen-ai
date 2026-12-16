import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import OptionChipGroup from '../components/OptionChipGroup.svelte';

const options = [
	{ value: 'cai_ngot', label: 'Cải ngọt' },
	{ value: 'cai_xanh', label: 'Cải xanh' },
	{ value: 'cai_be', label: 'Cải bẹ' },
];

describe('OptionChipGroup', () => {
	it('chọn một ứng viên và phát value qua onchange', async () => {
		const onchange = vi.fn();
		const { getByRole } = render(OptionChipGroup, {
			props: { options, value: '', onchange },
		});

		const target = getByRole('button', { name: 'Cải ngọt' });
		await fireEvent.click(target);

		expect(onchange).toHaveBeenCalledWith('cai_ngot');
		expect(target.getAttribute('aria-pressed')).toBe('true');
		expect(getByRole('button', { name: 'Cải xanh' }).getAttribute('aria-pressed')).toBe('false');
	});

	it('chọn nhiều ứng viên và bỏ chọn khi bấm lại', async () => {
		const onchange = vi.fn();
		const { getByRole } = render(OptionChipGroup, {
			props: { options, value: ['cai_ngot'], multiple: true, onchange },
		});

		const xanh = getByRole('button', { name: 'Cải xanh' });
		await fireEvent.click(xanh);
		expect(onchange).toHaveBeenLastCalledWith(['cai_ngot', 'cai_xanh']);

		await fireEvent.click(getByRole('button', { name: 'Cải ngọt' }));
		expect(onchange).toHaveBeenLastCalledWith(['cai_xanh']);
	});

	it('không phát onchange khi disabled', async () => {
		const onchange = vi.fn();
		const { getByRole } = render(OptionChipGroup, {
			props: { options, disabled: true, onchange },
		});
		const target = getByRole('button', { name: 'Cải bẹ' });
		expect(target.hasAttribute('disabled')).toBe(true);
		await fireEvent.click(target);
		expect(onchange).not.toHaveBeenCalled();
	});
});
