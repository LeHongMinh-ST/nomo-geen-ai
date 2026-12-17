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

	it('hỗ trợ chọn nhiều giá trị và giữ danh sách mở', async () => {
		const onmultichange = vi.fn();
		const { getByRole } = render(SelectCombobox, {
			props: { label: 'Cây trồng', options, multiple: true, onmultichange },
		});

		await fireEvent.click(getByRole('button', { name: /Cây trồng/ }));
		expect(getByRole('listbox', { name: 'Cây trồng' }).getAttribute('aria-multiselectable')).toBe(
			'true',
		);

		await fireEvent.click(getByRole('option', { name: /Cải ngọt/ }));
		await fireEvent.click(getByRole('option', { name: /Cải xanh/ }));
		expect(onmultichange).toHaveBeenLastCalledWith(
			['cai_ngot', 'cai_xanh'],
			[options[0], options[1]],
		);
		expect(getByRole('listbox', { name: 'Cây trồng' })).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Xong' }));
		expect(getByRole('button', { name: /Cây trồng: Cải ngọt, Cải xanh/ })).toBeTruthy();
	});

	it('giữ lựa chọn cũ khi options thay đổi do search async', async () => {
		const onSearch = vi.fn();
		const onmultichange = vi.fn();
		const { getByRole, getByLabelText, rerender } = render(SelectCombobox, {
			props: {
				label: 'Cây trồng',
				options,
				multiple: true,
				filterLocally: false,
				onSearch,
				onmultichange,
			},
		});

		await fireEvent.click(getByRole('button', { name: /Cây trồng/ }));
		await fireEvent.click(getByRole('option', { name: /Cải ngọt/ }));
		expect(onmultichange).toHaveBeenLastCalledWith(['cai_ngot'], [options[0]]);

		await fireEvent.input(getByLabelText('Tìm kiếm trong danh sách'), {
			target: { value: 'xanh' },
		});
		expect(onSearch).toHaveBeenCalledWith('xanh');
		await rerender({
			label: 'Cây trồng',
			options: [options[1]],
			values: ['cai_ngot'],
			multiple: true,
			filterLocally: false,
			onSearch,
			onmultichange,
		});

		await fireEvent.click(getByRole('option', { name: /Cải xanh/ }));
		expect(onmultichange).toHaveBeenLastCalledWith(
			['cai_ngot', 'cai_xanh'],
			[options[0], options[1]],
		);

		await fireEvent.click(getByRole('button', { name: 'Xong' }));
		expect(getByRole('button', { name: /Cây trồng: Cải ngọt, Cải xanh/ })).toBeTruthy();
	});

	it('hiển thị trạng thái đang tải khi tìm kiếm async', async () => {
		const onSearch = vi.fn();
		const { getByRole, getByText } = render(SelectCombobox, {
			props: { label: 'Xã/Phường', options: [], loading: true, onSearch },
		});

		await fireEvent.click(getByRole('button', { name: /Xã\/Phường/ }));
		expect(getByText('Đang tải lựa chọn…')).toBeTruthy();
		await fireEvent.input(getByRole('searchbox', { name: 'Tìm kiếm trong danh sách' }), {
			target: { value: 'Uy Nỗ' },
		});
		expect(onSearch).toHaveBeenCalledWith('Uy Nỗ');
	});
});
