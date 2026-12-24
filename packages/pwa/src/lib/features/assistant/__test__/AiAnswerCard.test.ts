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

		expect(getByText('Mình chưa trả lời được câu này')).toBeTruthy();
		expect(getByText('Mất kết nối tới kho tri thức')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Cách chăm sóc cải ngọt?' }));
		expect(onFallbackSelect).toHaveBeenCalledWith({
			value: 'care',
			label: 'Cách chăm sóc cải ngọt?',
		});
	});

	it('không hiện nhãn GROUNDED, vẫn gắn chunkId vào hàng nguồn', () => {
		const { getByText, getByRole, queryByText } = render(AiAnswerCard, {
			props: {
				data: {
					answerKind: 'GROUNDED',
					conclusion: 'Bắt sâu thủ công để giảm sâu tơ.',
					sources: [
						{
							title: 'Phòng trừ sâu tơ trên cải ngọt',
							subtitle: 'Phiên bản 1',
							chunkId: 'legacy:kb-1@1',
						},
					],
					disclaimer: 'Thông tin tham khảo.',
				},
			},
		});

		expect(queryByText('GROUNDED · Có nguồn đã duyệt')).toBeNull();
		expect(getByText('Phòng trừ sâu tơ trên cải ngọt')).toBeTruthy();
		expect(queryByText(/Mã đoạn/)).toBeNull();
		const row = getByText('Phòng trừ sâu tơ trên cải ngọt').closest('li');
		expect(row?.getAttribute('data-chunk-id')).toBe('legacy:kb-1@1');
		const card = getByRole('article');
		expect(card.getAttribute('data-answer-kind')).toBe('GROUNDED');
	});

	it('không hiện nhãn policy nhưng vẫn giữ data-answer-kind', () => {
		const { getByRole, queryByText } = render(AiAnswerCard, {
			props: {
				data: {
					answerKind: 'FALLBACK',
					conclusion: 'Hiện chưa có dữ liệu đã được duyệt cho câu hỏi này.',
					disclaimer: 'Trợ lý không kết luận.',
				},
			},
		});

		expect(queryByText('FALLBACK · Chưa có dữ liệu đã duyệt')).toBeNull();
		expect(queryByText('Nguồn tham khảo')).toBeNull();
		expect(getByRole('article').getAttribute('data-answer-kind')).toBe('FALLBACK');
	});

	it('chưa cho đánh giá khi câu trả lời còn đang viết', async () => {
		const data = { answerKind: 'GROUNDED' as const, conclusion: 'Bắt sâu bằng tay.' };
		const { queryByRole, rerender } = render(AiAnswerCard, {
			props: { data, variant: 'voice', partial: true },
		});
		expect(queryByRole('button', { name: 'Hữu ích' })).toBeNull();
		await rerender({ data, variant: 'voice', partial: false });
		expect(queryByRole('button', { name: 'Hữu ích' })).not.toBeNull();
	});

	it('báo lỗi khi gửi phản hồi thất bại', async () => {
		const onFeedback = vi.fn().mockRejectedValue(new Error('network'));
		const { getByRole, findByText } = render(AiAnswerCard, {
			props: { data, onFeedback },
		});

		await fireEvent.click(getByRole('button', { name: 'Hữu ích' }));
		expect(await findByText('Chưa gửi được phản hồi. Vui lòng thử lại.')).toBeTruthy();
		expect(getByRole('button', { name: 'Hữu ích' }).getAttribute('aria-pressed')).toBe('false');
	});

	it('gửi cả phản hồi Hữu ích và Không đúng, hiển thị phạm vi vùng + ngày cập nhật', async () => {
		const onFeedback = vi.fn();
		const { getByRole, getByText, findByText } = render(AiAnswerCard, {
			props: {
				data: {
					answerKind: 'GROUNDED',
					conclusion: 'Theo tri thức đã duyệt.',
					sources: [
						{
							title: 'Phòng trừ sâu tơ tại xã Ba Đình',
							subtitle: 'Phiên bản 2 · Cấp xã 00004 · Cấp tỉnh 01 · Cập nhật 20/12/2026',
							chunkId: 'chunk-commune',
						},
					],
				},
				onFeedback,
			},
		});

		expect(getByText('Phòng trừ sâu tơ tại xã Ba Đình')).toBeTruthy();
		expect(
			getByText('Phiên bản 2 · Cấp xã 00004 · Cấp tỉnh 01 · Cập nhật 20/12/2026'),
		).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Hữu ích' }));
		expect(onFeedback).toHaveBeenLastCalledWith('useful');
		expect(await findByText('Đã ghi nhận phản hồi: Hữu ích')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Không đúng' }));
		expect(onFeedback).toHaveBeenLastCalledWith('not-useful');
		expect(await findByText('Đã ghi nhận phản hồi: Không đúng')).toBeTruthy();
	});

	it('vô hiệu hoá feedback và không báo thành công khi không có handler', async () => {
		const { getByRole, queryByText } = render(AiAnswerCard, {
			props: { data },
		});
		const useful = getByRole('button', { name: 'Hữu ích' });
		expect(useful.hasAttribute('disabled')).toBe(true);
		expect(getByRole('button', { name: 'Không đúng' }).hasAttribute('disabled')).toBe(true);
		await fireEvent.click(useful);
		expect(queryByText(/Đã ghi nhận phản hồi/)).toBeNull();
	});
});
