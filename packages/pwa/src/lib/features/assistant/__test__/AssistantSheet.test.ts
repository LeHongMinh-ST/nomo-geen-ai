import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AssistantSheet from '../components/AssistantSheet.svelte';

describe('AssistantSheet', () => {
	it('chỉ hiện Hỏi AI và Chụp chẩn đoán, ẩn tạm hai thẻ còn lại', () => {
		const { getByRole, queryByRole, getByText } = render(AssistantSheet, {
			props: { open: true },
		});

		expect(getByText('Trợ lý NomoGreen')).toBeTruthy();
		expect(getByText('Có cần giúp việc gì hôm nay?')).toBeTruthy();
		expect(getByRole('button', { name: /Hỏi AI/ })).toBeTruthy();
		expect(getByRole('button', { name: /Chụp/ })).toBeTruthy();
		expect(queryByRole('button', { name: /Đọc nhãn/ })).toBeNull();
		expect(queryByRole('button', { name: /Kiểm tra trước/ })).toBeNull();
		expect(getByText('Hỏi gần đây')).toBeTruthy();
	});

	it('chọn Hỏi AI, gần đây và Chụp chẩn đoán gọi đúng callback rồi đóng', async () => {
		const onAsk = vi.fn();
		const onDiagnose = vi.fn();
		const onRecent = vi.fn();
		const { getByRole, rerender } = render(AssistantSheet, {
			props: { open: true, onAsk, onDiagnose, onRecent },
		});

		await fireEvent.click(getByRole('button', { name: /Hỏi AI/ }));
		expect(onAsk).toHaveBeenCalledOnce();
		await rerender({ open: true, onAsk, onDiagnose, onRecent });

		await fireEvent.click(getByRole('button', { name: /Chụp/ }));
		expect(onDiagnose).toHaveBeenCalledOnce();
		await rerender({ open: true, onAsk, onDiagnose, onRecent });

		await fireEvent.click(getByRole('button', { name: /Gà đi phân/ }));
		expect(onRecent).toHaveBeenCalledWith('Gà đi phân lẫn màu là bệnh gì?');
	});
});
