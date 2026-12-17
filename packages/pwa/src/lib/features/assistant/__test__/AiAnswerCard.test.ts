import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AiAnswerCard from '../components/AiAnswerCard.svelte';

describe('AiAnswerCard', () => {
	const data = {
		question: 'Lá cà chua bị vàng thì sao?',
		conclusion: 'Có thể do thiếu đạm hoặc nấm lá.',
		details: ['Kiểm tra mặt dưới lá', 'Tỉa lá bệnh và bón cân đối'],
		confidence: 0.86,
		sources: [
			{ title: 'Kho tri thức cà chua — vùng Đồng bằng Bắc Bộ', subtitle: 'Đã duyệt 12/2026' },
		],
		disclaimer: 'Kết quả từ AI mang tính tham khảo.',
	};

	it('hiển thị kết luận, các bước, độ tin cậy, nguồn và disclaimer', () => {
		const { getByText } = render(AiAnswerCard, { props: { data } });

		expect(getByText('Có thể do thiếu đạm hoặc nấm lá.')).toBeTruthy();
		expect(getByText('Kiểm tra mặt dưới lá')).toBeTruthy();
		expect(getByText('Tin cậy 86%')).toBeTruthy();
		expect(getByText('Kho tri thức cà chua — vùng Đồng bằng Bắc Bộ')).toBeTruthy();
		expect(getByText('Kết quả từ AI mang tính tham khảo.')).toBeTruthy();
	});

	it('phát feedback và action cho người dùng', async () => {
		const onFeedback = vi.fn();
		const onAction = vi.fn();
		const { getByRole } = render(AiAnswerCard, {
			props: {
				data,
				onFeedback,
				actions: [{ label: 'Kiểm tra trước khi phun', onclick: onAction }],
			},
		});

		await fireEvent.click(getByRole('button', { name: 'Hữu ích' }));
		expect(onFeedback).toHaveBeenCalledWith('useful');
		await fireEvent.click(getByRole('button', { name: 'Kiểm tra trước khi phun' }));
		expect(onAction).toHaveBeenCalledOnce();
	});

	it('chỉ hiển thị tối đa 3 bước/lý do và không bịa nguồn khi không có', () => {
		const { queryByText } = render(AiAnswerCard, {
			props: {
				data: {
					conclusion: 'Kết luận ngắn.',
					details: ['Bước 1', 'Bước 2', 'Bước 3', 'Bước 4'],
				},
			},
		});

		expect(queryByText('Bước 3')).toBeTruthy();
		expect(queryByText('Bước 4')).toBeNull();
		expect(queryByText('Nguồn tham khảo')).toBeNull();
	});

	it('hiển thị lỗi/fallback Q&A và cho thử lại hoặc chọn câu gợi ý', async () => {
		const onRetry = vi.fn();
		const onFallbackSelect = vi.fn();
		const { getByText, getByRole } = render(AiAnswerCard, {
			props: {
				error: 'Mất kết nối tới kho tri thức',
				fallbackQuestions: [{ value: 'care', label: 'Cách chăm sóc cải ngọt?' }],
				onRetry,
				onFallbackSelect,
			},
		});

		expect(getByText('Em chưa trả lời được câu này')).toBeTruthy();
		expect(getByText('Mất kết nối tới kho tri thức')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Cách chăm sóc cải ngọt?' }));
		expect(onFallbackSelect).toHaveBeenCalledWith({
			value: 'care',
			label: 'Cách chăm sóc cải ngọt?',
		});
	});
});
