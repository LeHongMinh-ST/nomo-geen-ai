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
});
