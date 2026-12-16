import { fireEvent, render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import Button from '../Button.svelte';

const label = createRawSnippet(() => ({ render: () => '<span>Chụp ảnh</span>' }));

describe('Button', () => {
	it('primary dùng nền green-600, chữ trắng và quầng CTA', () => {
		const { getByRole } = render(Button, { props: { children: label } });
		const button = getByRole('button', { name: 'Chụp ảnh' });

		expect(button.className).toContain('bg-green-600');
		expect(button.className).toContain('text-white');
		expect(button.className).toContain('shadow-cta');
	});

	it('primary cỡ dialog vẫn giữ chữ trắng khi gộp text-16', () => {
		const { getByRole } = render(Button, {
			props: { children: label, variant: 'primary', size: 'dialog' },
		});
		const button = getByRole('button', { name: 'Chụp ảnh' });

		expect(button.className).toContain('bg-green-600');
		expect(button.className).toContain('text-white');
		expect(button.className).toContain('text-16');
	});

	it('secondary dùng nền blue-600, chữ trắng', () => {
		const { getByRole } = render(Button, {
			props: { children: label, variant: 'secondary' },
		});
		const button = getByRole('button', { name: 'Chụp ảnh' });

		expect(button.className).toContain('bg-blue-600');
		expect(button.className).toContain('text-white');
		expect(button.className).not.toContain('shadow-cta');
	});

	it('loading thì disabled, aria-busy và không kích hoạt click', async () => {
		const onclick = vi.fn();
		const { getByRole } = render(Button, {
			props: { children: label, loading: true, onclick },
		});
		const button = getByRole('button', { name: 'Chụp ảnh' }) as HTMLButtonElement;

		expect(button.disabled).toBe(true);
		expect(button.getAttribute('aria-busy')).toBe('true');
		await fireEvent.click(button);
		expect(onclick).not.toHaveBeenCalled();
	});
});
