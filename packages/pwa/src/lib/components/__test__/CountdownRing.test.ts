import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import CountdownRing from '../CountdownRing.svelte';

describe('CountdownRing', () => {
	it('hiển thị số ngày còn lại và trạng thái chưa an toàn', () => {
		const { container } = render(CountdownRing, {
			props: { remaining: 6, total: 7, note: 'Dâu tây · phun 14/12' },
		});
		expect(container.textContent).toContain('6');
		expect(container.textContent).toContain('ngày nữa');
		expect(container.textContent).toContain('Chưa ăn');
		expect(container.textContent).toContain('Dâu tây · phun 14/12');
	});

	it('hiển thị ✓ và trạng thái an toàn khi hết thời gian cách ly', () => {
		const { container } = render(CountdownRing, {
			props: { remaining: 0, total: 7 },
		});
		expect(container.textContent).toContain('✓');
		expect(container.textContent).toContain('đủ ngày');
		expect(container.textContent).toContain('Ăn được');
	});
});
