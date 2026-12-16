import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import SelectCombobox from '../SelectCombobox.svelte';

const options = [
	{ value: 'cai_ngot', label: 'Cải ngọt', description: 'Rau ăn lá' },
	{ value: 'cai_xanh', label: 'Cải xanh' },
	{ value: 'cai_be', label: 'Cải bẹ', disabled: true },
];

describe('SelectCombobox', () => {
	it('mở danh sách, tìm kiếm và chọn một phương án', async () => {
		const onchange = vi.fn();
		const { getByRole, getByLabelText, queryByText } = render(SelectCombobox, {
			props: { label: 'Loại cây', options, value: '', onchange },
		});

		await fireEvent.click(getByRole('button', { name: /Chọn một mục/ }));
		expect(getByRole('listbox', { name: 'Loại cây' })).toBeTruthy();
		expect(getByRole('option', { name: /Cải bẹ/ })).toBeTruthy();

		const search = getByLabelText('Tìm kiếm trong danh sách');
		await fireEvent.input(search, { target: { value: 'xanh' } });
		expect(queryByText('Cải ngọt')).toBeNull();

		await fireEvent.click(getByRole('option', { name: /Cải xanh/ }));
		expect(onchange).toHaveBeenCalledWith('cai_xanh', options[1]);
		expect(getByRole('button', { name: /Cải xanh/ })).toBeTruthy();
	});

	it('không cho chọn phương án disabled', async () => {
		const onchange = vi.fn();
		const { getByRole } = render(SelectCombobox, {
			props: { label: 'Loại cây', options, onchange },
		});
		await fireEvent.click(getByRole('button', { name: /Chọn một mục/ }));
		const option = getByRole('option', { name: /Cải bẹ/ });
		expect(option.hasAttribute('disabled')).toBe(true);
		await fireEvent.click(option);
		expect(onchange).not.toHaveBeenCalled();
	});
});
