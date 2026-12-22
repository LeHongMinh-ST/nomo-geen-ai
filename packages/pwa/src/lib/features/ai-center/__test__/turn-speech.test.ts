import { describe, expect, it } from 'vitest';
import type { AssistantTurn } from '../assistant-conversation';
import { turnSpeechText } from '../turn-speech';

const turn = (patch: Partial<AssistantTurn>): AssistantTurn => ({
	id: 't',
	role: 'assistant',
	text: '',
	...patch,
});
const option = (label: string) => ({ value: label, label });

describe('turnSpeechText', () => {
	it('đọc câu hỏi lại kèm lựa chọn, không lặp khi câu hỏi đã nêu', () => {
		const clarification = {
			question: 'Bạn muốn ghi việc nào?',
			options: [option('Tưới nước'), option('Bón phân')],
		};
		expect(turnSpeechText(turn({ kind: 'CLARIFY', clarification }))).toBe(
			'Bạn muốn ghi việc nào? Bạn có thể chọn: Tưới nước, Bón phân.',
		);
		const listed = { question: 'Cải ngọt hay Cải xanh?', options: [option('Cải ngọt')] };
		expect(turnSpeechText(turn({ kind: 'CLARIFY', clarification: listed }))).toBe(listed.question);
	});

	it('đọc đúng các ý đang hiện trên thẻ trả lời', () => {
		const answer = { conclusion: 'Kết luận', details: ['một', 'hai', 'ba 5 m²'] };
		const speech = turnSpeechText(turn({ kind: 'ANSWER', answer: answer as never }));
		expect(speech).toContain('ba 5 mét vuông');
	});

	it('đọc lý do chặn, câu trả lời thường và lỗi ảnh; im khi đang phân tích', () => {
		expect(turnSpeechText(turn({ kind: 'BLOCKED', text: 'Chưa hỗ trợ.' }))).toBe('Chưa hỗ trợ.');
		expect(turnSpeechText(turn({ text: 'Chào bạn.' }))).toBe('Chào bạn.');
		expect(turnSpeechText(turn({ diagnosis: { phase: 'ERROR', error: 'Mất mạng.' } }))).toContain(
			'Mất mạng.',
		);
		expect(turnSpeechText(turn({ diagnosis: { phase: 'ANALYZING' } }))).toBe('');
	});

	it('kết quả ảnh luôn nói "nghi" và kèm lưu ý', () => {
		const speech = turnSpeechText(
			turn({
				diagnosis: {
					phase: 'COMPLETED',
					case: {
						status: 'COMPLETED',
						disclaimer: 'Chỉ để tham khảo.',
						candidates: [
							{
								candidateId: 'c',
								rank: 1,
								label: 'Sương mai',
								confidence: 0.8,
								observedSymptoms: ['đốm vàng'],
							},
						],
					} as never,
				},
			}),
		);
		expect(speech).toBe(
			'Ảnh nghi Sương mai, độ tin cậy 80 phần trăm. Dấu hiệu ghi nhận: đốm vàng. Chỉ để tham khảo.',
		);
	});
});
