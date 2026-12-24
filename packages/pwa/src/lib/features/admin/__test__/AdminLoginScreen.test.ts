import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/kernel/api';
import AdminLoginScreen from '../components/AdminLoginScreen.svelte';
import type { AdminUser } from '../types';

const adminUser: AdminUser = {
	id: 'admin-1',
	email: 'admin@nomogreen.test',
	displayName: 'Quản trị',
	role: 'ADMIN',
};

describe('AdminLoginScreen', () => {
	it('shows the mapped error for wrong credentials', async () => {
		const login = vi
			.fn()
			.mockRejectedValue(
				new ApiError('INVALID_CREDENTIALS', 'Số điện thoại/email hoặc mật khẩu không đúng.', 401),
			);
		const { getByLabelText, getByRole, findByRole } = render(AdminLoginScreen, {
			props: { login },
		});
		await fireEvent.input(getByLabelText(/Email/), {
			target: { value: 'admin@nomogreen.test' },
		});
		await fireEvent.input(getByLabelText(/Mật khẩu/), {
			target: { value: 'wrong-password' },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));
		const alert = await findByRole('alert');
		expect(alert.textContent).toContain('Email hoặc mật khẩu không đúng.');
		expect(login).toHaveBeenCalledWith('admin@nomogreen.test', 'wrong-password');
	});

	it('shows a generic toast and hides framework details on 404', async () => {
		const login = vi
			.fn()
			.mockRejectedValue(new ApiError('HTTP_404', 'Cannot POST /api/v1/admin/auth/login', 404));
		const { getByLabelText, getByRole, findByRole, queryByText } = render(AdminLoginScreen, {
			props: { login },
		});
		await fireEvent.input(getByLabelText(/Email/), {
			target: { value: 'admin@nomogreen.test' },
		});
		await fireEvent.input(getByLabelText(/Mật khẩu/), {
			target: { value: 'password-123' },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));
		const alert = await findByRole('alert');
		expect(alert.textContent).toContain(
			'Chưa đăng nhập được. Vui lòng kiểm tra kết nối máy chủ và thử lại.',
		);
		expect(queryByText(/Cannot POST/)).toBeNull();
	});

	it('shows the rate limit message on 429', async () => {
		const login = vi
			.fn()
			.mockRejectedValue(
				new ApiError(
					'LOGIN_RATE_LIMITED',
					'Bạn thử đăng nhập quá nhanh. Vui lòng thử lại sau ít phút.',
					429,
				),
			);
		const { getByLabelText, getByRole, findByText } = render(AdminLoginScreen, {
			props: { login },
		});
		await fireEvent.input(getByLabelText(/Email/), {
			target: { value: 'admin@nomogreen.test' },
		});
		await fireEvent.input(getByLabelText(/Mật khẩu/), {
			target: { value: 'password-123' },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));
		expect(
			await findByText('Bạn thử đăng nhập quá nhanh. Vui lòng thử lại sau ít phút.'),
		).toBeTruthy();
	});

	it('marks the form busy while submitting and calls onSuccess', async () => {
		const pending = Promise.withResolvers<AdminUser>();
		const login = vi.fn(() => pending.promise);
		const onSuccess = vi.fn();
		const { getByLabelText, getByRole } = render(AdminLoginScreen, {
			props: { login, onSuccess },
		});
		await fireEvent.input(getByLabelText(/Email/), {
			target: { value: 'admin@nomogreen.test' },
		});
		await fireEvent.input(getByLabelText(/Mật khẩu/), {
			target: { value: 'password-123' },
		});
		const submit = getByRole('button', { name: 'Đăng nhập' });
		await fireEvent.click(submit);
		await waitFor(() => {
			expect(submit.getAttribute('aria-busy')).toBe('true');
			expect(submit.hasAttribute('disabled')).toBe(true);
		});
		expect(getByLabelText(/Email/).hasAttribute('disabled')).toBe(true);
		pending.resolve(adminUser);
		await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(adminUser));
	});

	it('requires both fields before calling login', async () => {
		const login = vi.fn();
		const { getByRole, findByText } = render(AdminLoginScreen, {
			props: { login },
		});
		await fireEvent.click(getByRole('button', { name: 'Đăng nhập' }));
		expect(await findByText('Vui lòng nhập email và mật khẩu.')).toBeTruthy();
		expect(login).not.toHaveBeenCalled();
	});
});
