import { fireEvent, render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import Chip from '../Chip.svelte';

const label = createRawSnippet(() => ({ render: () => 'Cải ngọt' }));

describe('Chip', () => {
	it('option đang chọn có nền xanh đậm và chữ trắng', () => {
		const { getByRole, getByText } = render(Chip, {
			props: { children: label, variant: 'option', icon: 'leaf', selected: true },
		});
		const button = getByRole('button', { name: 'Cải ngọt' });

		expect(button.getAttribute('aria-pressed')).toBe('true');
		expect(button.className).toContain('bg-green-600');
		expect(button.className).toContain('text-white');
		expect(getByText('Cải ngọt').className).toContain('text-white');
	});

	it('option chưa chọn nền trắng, chữ ink và gọi onclick', async () => {
		const onclick = vi.fn();
		const { getByRole } = render(Chip, {
			props: { children: label, variant: 'option', icon: 'leaf', selected: false, onclick },
		});
		const button = getByRole('button', { name: 'Cải ngọt' });

		expect(button.getAttribute('aria-pressed')).toBe('false');
		expect(button.className).toContain('bg-white');
		expect(button.className).not.toContain('bg-green-600');
		await fireEvent.click(button);
		expect(onclick).toHaveBeenCalledOnce();
	});
});
