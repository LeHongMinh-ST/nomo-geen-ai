import { describe, expect, it } from 'vitest';
import { answerRevealTotal, visibleAnswerData } from '../answer-reveal';

describe('answer reveal', () => {
	const data = {
		conclusion: 'Kết luận.',
		details: ['Bước một', 'Bước hai', 'Bước ba', 'Bước bốn'],
	};

	it('reveals conclusion before details and caps details to card display', () => {
		expect(answerRevealTotal(data)).toBe(
			'Kết luận.'.length + 'Bước một'.length + 'Bước hai'.length + 'Bước ba'.length,
		);

		expect(visibleAnswerData(data, 0)).toMatchObject({ conclusion: '…', details: [] });
		expect(visibleAnswerData(data, 3)).toMatchObject({ conclusion: 'Kết', details: [] });
		expect(visibleAnswerData(data, 'Kết luận.'.length + 4)).toMatchObject({
			conclusion: 'Kết luận.',
			details: ['Bước'],
		});
		expect(visibleAnswerData(data, answerRevealTotal(data))).toBe(data);
	});

	it('returns full data when visible count exceeds total', () => {
		expect(visibleAnswerData(data, 10_000)).toBe(data);
	});
});
