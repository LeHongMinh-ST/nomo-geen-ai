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

	it('giới hạn tối đa 4 ứng viên và có chip Khác/Để sau/Không biết', async () => {
		const onfallback = vi.fn();
		const manyOptions = [
			...options,
			{ value: 'cai_tim', label: 'Cải tím' },
			{ value: 'cai_trang', label: 'Cải trắng' },
		];
		const { getByRole, queryByRole } = render(OptionChipGroup, {
			props: {
				options: manyOptions,
				fallbackActions: ['other', 'later', 'unknown'],
				onfallback,
			},
		});

		expect(getByRole('button', { name: 'Cải bẹ' })).toBeTruthy();
		expect(getByRole('button', { name: 'Cải tím' })).toBeTruthy();
		expect(queryByRole('button', { name: 'Cải trắng' })).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Khác' }));
		await fireEvent.click(getByRole('button', { name: 'Để sau' }));
		await fireEvent.click(getByRole('button', { name: 'Không biết' }));
		expect(onfallback.mock.calls.map(([action]) => action)).toEqual(['other', 'later', 'unknown']);
	});
});
