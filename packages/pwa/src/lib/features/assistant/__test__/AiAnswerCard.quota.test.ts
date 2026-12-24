import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import AiAnswerCard from '../components/AiAnswerCard.svelte';

describe('AiAnswerCard quota', () => {
	it('links a quota-limited answer to the plan screen', () => {
		const { getByRole } = render(AiAnswerCard, {
			props: {
				data: {
					conclusion: 'Bạn đã dùng hết lượt hỏi miễn phí. Chọn gói để hỏi tiếp nhé.',
					details: [],
					quota: {
						kind: 'QUESTION',
						used: 1,
						limit: 1,
						resetsOn: null,
					},
				},
			},
		});
		expect(getByRole('link', { name: 'Xem gói' }).getAttribute('href')).toBe('/profile/plan');
	});
});
