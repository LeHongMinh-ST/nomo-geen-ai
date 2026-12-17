import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import LabelEditSheet from '../components/LabelEditSheet.svelte';
import type { LabelProductData } from '../types';

const label: LabelProductData = {
	productName: 'AbaGreen 3.6EC',
	activeIngredient: 'Abamectin',
	concentration: '3.6% (36 g/lít)',
	dosage: '10 ml/bình 16 lít',
	withdrawalPeriod: '7 ngày',
	legible: false,
	catalogMatched: true,
};

describe('LabelEditSheet', () => {
	it('sửa tay các trường và trả về dữ liệu đã gộp khi lưu', async () => {
		const onSave = vi.fn();
		const { getByLabelText, getByRole } = render(LabelEditSheet, {
			props: { open: true, value: label, onSave },
		});

		expect(getByRole('heading', { name: 'Sửa thông tin nhãn' })).toBeTruthy();
		const nameInput = getByLabelText(/Tên thương mại/);
		await fireEvent.input(nameInput, { target: { value: 'AbaGreen 3.6EC (nhập tay)' } });
		const dosageInput = getByLabelText('Liều dùng');
		await fireEvent.input(dosageInput, { target: { value: '12 ml/bình 16 lít' } });
		const explanation = getByLabelText('Giải thích dễ hiểu');
		await fireEvent.input(explanation, { target: { value: 'Pha 12 ml cho bình 16 lít.' } });

		await fireEvent.click(getByRole('button', { name: 'Lưu thông tin' }));
		expect(onSave).toHaveBeenCalledOnce();
		expect(onSave.mock.calls[0][0]).toMatchObject({
			productName: 'AbaGreen 3.6EC (nhập tay)',
			activeIngredient: 'Abamectin',
			dosage: '12 ml/bình 16 lít',
			withdrawalPeriod: '7 ngày',
			plainExplanation: 'Pha 12 ml cho bình 16 lít.',
		});
	});

	it('thiếu tên thương mại thì khóa lưu và báo lỗi', async () => {
		const onSave = vi.fn();
		const { getByLabelText, getByRole, getByText } = render(LabelEditSheet, {
			props: { open: true, value: label, onSave },
		});

		const nameInput = getByLabelText(/Tên thương mại/);
		await fireEvent.input(nameInput, { target: { value: '   ' } });
		expect(getByText('Cần nhập tên thương mại')).toBeTruthy();
		const saveButton = getByRole('button', { name: 'Lưu thông tin' });
		expect(saveButton.hasAttribute('disabled')).toBe(true);
		await fireEvent.click(saveButton);
		expect(onSave).not.toHaveBeenCalled();
	});

	it('hiển thị lỗi tải lên, trạng thái đang lưu và hủy', async () => {
		const oncancel = vi.fn();
		const { getByText, getByRole, rerender } = render(LabelEditSheet, {
			props: { open: true, value: label, saving: true, error: 'Mạng yếu', oncancel },
		});
		expect(getByText('Chưa lưu được thông tin')).toBeTruthy();
		expect(getByText('Mạng yếu')).toBeTruthy();
		expect(getByRole('button', { name: 'Đang lưu…' }).hasAttribute('disabled')).toBe(true);

		await rerender({ open: true, value: label, saving: false, oncancel });
		await fireEvent.click(getByRole('button', { name: 'Hủy' }));
		expect(oncancel).toHaveBeenCalledOnce();
	});

	it('đồng bộ lại dữ liệu khi mở lại sheet với value mới', async () => {
		const onSave = vi.fn();
		const { getByLabelText, getByRole, rerender } = render(LabelEditSheet, {
			props: { open: false, value: label, onSave },
		});
		await rerender({
			open: true,
			value: { ...label, productName: 'Sản phẩm mới' },
			onSave,
		});
		const nameInput = getByLabelText(/Tên thương mại/) as HTMLInputElement;
		expect(nameInput.value).toBe('Sản phẩm mới');
		await fireEvent.click(getByRole('button', { name: 'Lưu thông tin' }));
		expect(onSave.mock.calls[0][0].productName).toBe('Sản phẩm mới');
	});
});
