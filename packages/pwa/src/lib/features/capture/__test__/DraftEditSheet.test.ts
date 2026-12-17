import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import DraftEditSheet from '../components/DraftEditSheet.svelte';

const options = [
	{ value: 'cai_ngot', label: 'Cải ngọt' },
	{ value: 'cai_xanh', label: 'Cải xanh' },
];

describe('DraftEditSheet', () => {
	it('hiển thị Đang sửa, sửa bằng giọng nói và ghi chú bỏ gợi ý cũ khi đổi slot phụ thuộc', async () => {
		const onVoice = vi.fn();
		const onchoose = vi.fn();
		const { getByText, getByRole, queryByText } = render(DraftEditSheet, {
			props: {
				open: true,
				fieldLabel: 'Loại cải',
				options,
				value: 'cai_ngot',
				hasDependents: true,
				onVoice,
				onchoose,
			},
		});

		expect(getByText(/Đang sửa: Loại cải/)).toBeTruthy();
		expect(queryByText('Đã bỏ gợi ý cũ cho các mục phụ thuộc.')).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Nói để sửa' }));
		expect(onVoice).toHaveBeenCalledOnce();

		await fireEvent.click(getByRole('button', { name: 'Cải xanh' }));
		expect(getByText('Đã bỏ gợi ý cũ cho các mục phụ thuộc.')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Xong' }));
		expect(onchoose).toHaveBeenCalledWith('cai_xanh', 'user_chip');
	});

	it('đồng bộ giá trị khi mở lại sheet sau khi prop value đổi', async () => {
		const onchoose = vi.fn();
		const { getByRole, queryByText, rerender } = render(DraftEditSheet, {
			props: {
				open: false,
				fieldLabel: 'Loại cải',
				options,
				value: 'cai_ngot',
				hasDependents: true,
				onchoose,
			},
		});

		await rerender({
			open: true,
			fieldLabel: 'Loại cải',
			options,
			value: 'cai_xanh',
			hasDependents: true,
			onchoose,
		});

		expect(queryByText('Đã bỏ gợi ý cũ cho các mục phụ thuộc.')).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Xong' }));
		expect(onchoose).toHaveBeenCalledWith('cai_xanh', 'user_chip');
	});

	it('gửi source user_text khi người dùng nhập tay', async () => {
		const onchoose = vi.fn();
		const { getByRole } = render(DraftEditSheet, {
			props: {
				open: true,
				fieldLabel: 'Loại cải',
				options,
				value: 'cai_ngot',
				onchoose,
			},
		});

		await fireEvent.input(getByRole('textbox', { name: 'Hoặc nhập khác' }), {
			target: { value: 'Cải rổ' },
		});
		await fireEvent.click(getByRole('button', { name: 'Xong' }));
		expect(onchoose).toHaveBeenCalledWith('Cải rổ', 'user_text');
	});
});
