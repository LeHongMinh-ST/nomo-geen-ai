import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import AssistantQuestionBubble from '../components/AssistantQuestionBubble.svelte';

const chips = [
	{ value: 'cai_ngot', label: 'Cải ngọt' },
	{ value: 'cai_xanh', label: 'Cải xanh' },
];

describe('AssistantQuestionBubble', () => {
	it('có Nghe đọc/Để sau, chip fallback Khác/Không biết và phát chọn chip', async () => {
		const onChoose = vi.fn();
		const onReadAloud = vi.fn();
		const onSkip = vi.fn();
		const { getByRole, getByText } = render(AssistantQuestionBubble, {
			props: { question: 'Loại cải nào ạ?', chips, onChoose, onReadAloud, onSkip },
		});

		await fireEvent.click(getByRole('button', { name: 'Nghe đọc' }));
		expect(onReadAloud).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Để sau' }));
		expect(onSkip).toHaveBeenCalledOnce();

		await fireEvent.click(getByRole('button', { name: 'Khác' }));
		await fireEvent.click(getByRole('button', { name: 'Không biết' }));
		expect(onChoose.mock.calls.map(([value]) => value)).toEqual(['other', 'unknown']);
		expect(getByText('Loại cải nào ạ?')).toBeTruthy();
	});

	it('giới hạn câu hỏi hiển thị tối đa 15 từ', () => {
		const longQuestion =
			'Hôm nay cô muốn ghi lại việc vừa làm trong vườn hay muốn hỏi em về cách chăm sóc rau cải ngọt đang bị vàng lá?';
		const { getByText, queryByText } = render(AssistantQuestionBubble, {
			props: { question: longQuestion, chips },
		});

		expect(queryByText(longQuestion)).toBeNull();
		expect(
			getByText('Hôm nay cô muốn ghi lại việc vừa làm trong vườn hay muốn hỏi em…'),
		).toBeTruthy();
	});
});
