import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';
import AdminShellHarness from './AdminShellHarness.svelte';

describe('AdminShell', () => {
	it('opens the mobile menu, closes it with Escape, and shows active navigation', async () => {
		page.url = new URL('http://localhost/admin');
		const onLogout = vi.fn();
		const { getByRole, getAllByRole, findByText } = render(AdminShellHarness, {
			props: {
				admin: {
					id: 'admin-1',
					email: 'admin@nomogreen.test',
					displayName: 'Quản trị',
					role: 'ADMIN',
				},
				onLogout,
			},
		});
		expect(await findByText('Nội dung quản trị')).toBeTruthy();
		expect(getByRole('link', { name: 'Thuê bao' })).toBeTruthy();
		expect(getByRole('link', { name: 'Gói dịch vụ' })).toBeTruthy();
		expect(getByRole('link', { name: 'Người dùng' })).toBeTruthy();
		expect(getByRole('link', { name: 'Thuê bao' }).getAttribute('aria-current')).toBe('page');

		const menu = getByRole('button', { name: 'Mở menu' });
		expect(menu.getAttribute('aria-expanded')).toBe('false');
		await fireEvent.click(menu);
		await waitFor(() =>
			expect(
				getAllByRole('button', { name: 'Đóng menu' }).some(
					(button) => button.getAttribute('aria-expanded') === 'true',
				),
			).toBe(true),
		);
		await fireEvent.keyDown(window, { key: 'Escape' });
		await waitFor(() =>
			expect(getByRole('button', { name: 'Mở menu' }).getAttribute('aria-expanded')).toBe('false'),
		);
		await fireEvent.click(getByRole('button', { name: 'Đăng xuất' }));
		await waitFor(() => expect(onLogout).toHaveBeenCalledOnce());
	});
});
