import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient, BillingPlansResponse } from '#lib/kernel/api';
import { supportHotline } from '#lib/kernel/support';
import PendingActivationScreen from '../components/PendingActivationScreen.svelte';

const authMocks = vi.hoisted(() => ({
	refreshPlanAccess: vi.fn(),
	logout: vi.fn(),
}));

const navigationMocks = vi.hoisted(() => ({
	goto: vi.fn(),
}));

vi.mock('#lib/features/auth', () => ({
	authRoutes: { login: '/login', register: '/register', pending: '/pending', home: '/home' },
	refreshPlanAccess: authMocks.refreshPlanAccess,
	logout: authMocks.logout,
}));

vi.mock('$app/navigation', async (importOriginal) => {
	const actual = await importOriginal<{ goto: (...args: unknown[]) => unknown }>();
	return { ...actual, goto: navigationMocks.goto };
});

const plansResponse: BillingPlansResponse = {
	plans: [
		{
			id: 'plan-co-ban',
			code: 'CO-BAN',
			name: 'Cơ bản',
			description: null,
			monthlyPriceVnd: 29000,
			questionLimit: 70,
			scanLimit: 50,
			status: 'ACTIVE',
			preview: {
				startsOn: '2026-12-25',
				carriedMonths: 0,
				dropsCurrentPlan: false,
			},
		},
	],
	payment: null,
};

function makeClient() {
	return {
		getBillingPlans: vi.fn().mockResolvedValue(structuredClone(plansResponse)),
	} as unknown as ApiClient;
}

describe('PendingActivationScreen', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		navigationMocks.goto.mockResolvedValue(undefined);
	});

	it('hiển thị thông báo liên hệ admin và thông tin các gói', async () => {
		const client = makeClient();
		const { findByText, getByText } = render(PendingActivationScreen, {
			props: { client },
		});
		expect(await findByText('Đăng ký thành công')).toBeTruthy();
		expect(getByText('Liên hệ quản trị viên NomoGreen')).toBeTruthy();
		expect(
			getByText(
				`Vui lòng liên hệ quản trị viên NomoGreen qua hotline ${supportHotline.number} để thanh toán và kích hoạt gói. Sau khi quản trị viên xác nhận và gán gói, bạn có thể vào ứng dụng.`,
			),
		).toBeTruthy();
		expect(await findByText('Cơ bản')).toBeTruthy();
		expect(getByText('29.000 ₫/tháng')).toBeTruthy();
		expect(getByText('70 câu hỏi · 50 lượt quét')).toBeTruthy();
	});

	it('báo chưa kích hoạt khi kiểm tra lại và vào app khi admin đã gán gói', async () => {
		const client = makeClient();
		authMocks.refreshPlanAccess.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
		const { findByRole, findByText } = render(PendingActivationScreen, {
			props: { client },
		});
		const button = await findByRole('button', {
			name: 'Tôi đã thanh toán — Kiểm tra kích hoạt',
		});
		await fireEvent.click(button);
		expect(
			await findByText(
				'Gói của bạn chưa được kích hoạt. Vui lòng liên hệ quản trị viên NomoGreen.',
			),
		).toBeTruthy();
		expect(navigationMocks.goto).not.toHaveBeenCalled();

		await fireEvent.click(button);
		await waitFor(() => {
			expect(navigationMocks.goto).toHaveBeenCalledWith('/home', { replaceState: true });
		});
	});
});
