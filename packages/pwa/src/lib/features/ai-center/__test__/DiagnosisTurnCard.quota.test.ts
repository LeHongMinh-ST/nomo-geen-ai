import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { AssistantTurn } from '../assistant-conversation';
import DiagnosisTurnCard from '../components/DiagnosisTurnCard.svelte';
import type { DiagnosisTurnState } from '../diagnosis-in-conversation';

function renderCard(state: DiagnosisTurnState) {
	const turn: AssistantTurn = {
		id: 'turn-1',
		role: 'assistant',
		text: '',
		diagnosis: state,
	};
	const handlers = {
		onRetake: vi.fn(),
		onOpenCase: vi.fn(),
		onRetry: vi.fn(),
		onDiscard: vi.fn(),
	};
	const result = render(DiagnosisTurnCard, {
		props: { turn, ...handlers },
	});
	return { ...result, ...handlers };
}

describe('DiagnosisTurnCard quota states', () => {
	it('direct 402 shows Xem gói and no retry button', () => {
		const { getByRole, queryByRole } = renderCard({
			phase: 'ERROR',
			errorCode: 'QUOTA_EXCEEDED',
			error: 'Bạn đã dùng hết lượt quét miễn phí. Chọn gói để quét tiếp nhé.',
			retryable: false,
		});
		expect(getByRole('link', { name: 'Xem gói' }).getAttribute('href')).toBe('/profile/plan');
		expect(queryByRole('button', { name: 'Thử lại' })).toBeNull();
		expect(queryByRole('button', { name: 'Gửi lại' })).toBeNull();
	});

	it('queued 402 shows Xem gói and Gửi lại for use after buying', async () => {
		const { getByRole, onRetry } = renderCard({
			phase: 'QUEUED',
			queued: true,
			retryable: true,
			errorCode: 'QUOTA_EXCEEDED',
			error: 'Bạn đã dùng hết lượt quét miễn phí.',
		});
		expect(getByRole('link', { name: 'Xem gói' }).getAttribute('href')).toBe('/profile/plan');
		await fireEvent.click(getByRole('button', { name: 'Gửi lại' }));
		expect(onRetry).toHaveBeenCalledWith('turn-1');
	});

	it('direct AI_DAILY_LIMIT request shows the fixed message without retry', () => {
		const { getByText, queryByRole } = renderCard({
			phase: 'ERROR',
			errorCode: 'AI_DAILY_LIMIT',
			error: 'Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.',
			retryable: false,
		});
		expect(getByText('Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.')).toBeTruthy();
		expect(queryByRole('button', { name: 'Thử lại' })).toBeNull();
	});

	it('AI_DAILY_LIMIT failure shows the fixed message without retry', () => {
		const { getByText, queryByRole } = renderCard({
			phase: 'FAILED',
			errorCode: 'AI_DAILY_LIMIT',
			error: 'Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.',
			retryable: true,
		});
		expect(getByText('Hôm nay bạn đã dùng trợ lý rất nhiều. Vui lòng thử lại sau.')).toBeTruthy();
		expect(queryByRole('button', { name: 'Thử lại' })).toBeNull();
		expect(queryByRole('button', { name: 'Chụp lại' })).toBeNull();
	});
});
