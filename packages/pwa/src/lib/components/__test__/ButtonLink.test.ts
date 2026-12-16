import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import ButtonLink from '../ButtonLink.svelte';

const label = createRawSnippet(() => ({ render: () => '<span>Xem Design System</span>' }));

describe('ButtonLink', () => {
	it('render anchor để SvelteKit điều hướng và preload link', () => {
		const { getByRole } = render(ButtonLink, {
			props: { children: label, href: '/design-system', full: true },
		});
		const link = getByRole('link', { name: 'Xem Design System' });

		expect(link.getAttribute('href')).toBe('/design-system');
		expect(link.className).toContain('bg-green-600');
		expect(link.className).toContain('shadow-cta');
		expect(link.className).toContain('w-full');
	});

	it('không thêm shadow-cta cho variant phụ', () => {
		const { getByRole } = render(ButtonLink, {
			props: { children: label, href: '/design-system', variant: 'tonal-green', full: false },
		});
		const link = getByRole('link', { name: 'Xem Design System' });

		expect(link.className).toContain('bg-mint-50');
		expect(link.className).not.toContain('shadow-cta');
		expect(link.className).not.toContain('w-full');
	});
});
