import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient, BillingMeResponse, BillingPlansResponse } from '#lib/kernel/api';
import { supportHotline } from '#lib/kernel/support';
import PlanScreen from '../components/PlanScreen.svelte';

const baseMe: BillingMeResponse = {
	plan: {
		id: 'plan-co-ban',
		code: 'CO-BAN',
		name: 'Cơ bản',
		description: null,
		monthlyPriceVnd: 29000,
		questionLimit: 70,
		scanLimit: 50,
		status: 'ACTIVE',
	},
	subscription: {
		id: 'sub-1',
		startsOn: '2026-12-01',
		expiresOn: '2026-12-31',
	},
	paidThrough: '2027-01-31',
	usage: {
		QUESTION: {
			kind: 'QUESTION',
			used: 12,
			limit: 70,
			resetsOn: '2027-01-01',
		},
		SCAN: { kind: 'SCAN', used: 50, limit: 50, resetsOn: '2027-01-01' },
	},
	enforced: true,
	pending: null,
	lastDecision: null,
};

const basePlans: BillingPlansResponse = {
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
				startsOn: '2027-02-01',
				carriedMonths: 0,
				dropsCurrentPlan: false,
			},
		},
	],
	payment: {
		bankName: 'Vietcombank',
		accountNumber: '0123456789',
		accountHolder: 'NOMO GREEN',
		transferContent: 'NOMO12345678',
	},
};

function makeClient(overrides: Partial<Record<keyof ApiClient, unknown>> = {}) {
	return {
		getBillingMe: vi.fn().mockResolvedValue(structuredClone(baseMe)),
		getBillingPlans: vi.fn().mockResolvedValue(structuredClone(basePlans)),
		createBillingRequest: vi.fn(),
		...overrides,
	} as unknown as ApiClient;
}

describe('PlanScreen', () => {
	it('shows current plan, usage and plans as read-only information', async () => {
		const client = makeClient();
		const { findByText, getAllByText, getByText, queryByRole } = render(PlanScreen, {
			props: { client },
		});
		expect(await findByText('Gói của tôi')).toBeTruthy();
		expect(getAllByText('Cơ bản').length).toBeGreaterThanOrEqual(2);
		expect(getByText('12/70')).toBeTruthy();
		expect(getByText('50/50')).toBeTruthy();
		expect(getByText('Hết hạn ngày 31/12/2026')).toBeTruthy();
		expect(getByText('Đã trả đến 31/01/2027')).toBeTruthy();
		expect(getByText('29.000 ₫/tháng')).toBeTruthy();
		expect(getByText('70 câu hỏi · 50 lượt quét')).toBeTruthy();
		expect(
			getByText(
				`Để đăng ký hoặc đổi gói, vui lòng liên hệ quản trị viên NomoGreen qua hotline ${supportHotline.number}.`,
			),
		).toBeTruthy();
		expect(queryByRole('button', { name: 'Tôi đã chuyển khoản' })).toBeNull();
		expect(client.createBillingRequest).not.toHaveBeenCalled();
	});

	it('hides quota cards when enforcement is off', async () => {
		const client = makeClient({
			getBillingMe: vi.fn().mockResolvedValue({ ...structuredClone(baseMe), enforced: false }),
		});
		const { findByText, queryByText } = render(PlanScreen, {
			props: { client },
		});
		expect(await findByText('Gói của tôi')).toBeTruthy();
		expect(queryByText('Lượt đã dùng')).toBeNull();
		expect(queryByText('12/70')).toBeNull();
	});

	it('shows unlimited limits and ignores legacy request states', async () => {
		const planWithUnlimited = {
			...structuredClone(basePlans.plans[0]),
			questionLimit: null,
			scanLimit: null,
		};
		const client = makeClient({
			getBillingMe: vi.fn().mockResolvedValue({
				...structuredClone(baseMe),
				pending: {
					planId: 'plan-co-ban',
					planName: 'Cơ bản',
					months: 2,
					createdAt: '2026-12-24T03:00:00.000Z',
				},
			}),
			getBillingPlans: vi.fn().mockResolvedValue({
				plans: [planWithUnlimited],
				payment: null,
			}),
		});
		const { findByText, queryByText } = render(PlanScreen, {
			props: { client },
		});
		expect(await findByText('Không giới hạn câu hỏi · Không giới hạn lượt quét')).toBeTruthy();
		expect(queryByText('Đang chờ duyệt')).toBeNull();
	});

	it('shows support path with no plans and no submit action', async () => {
		const client = makeClient({
			getBillingPlans: vi.fn().mockResolvedValue({ plans: [], payment: null }),
		});
		const { findByText, queryByRole } = render(PlanScreen, {
			props: { client },
		});
		expect(await findByText('Chưa có gói dịch vụ')).toBeTruthy();
		expect(queryByRole('button', { name: 'Tôi đã chuyển khoản' })).toBeNull();
		expect(client.createBillingRequest).not.toHaveBeenCalled();
	});

	it('shows a retryable load error and empty plans state', async () => {
		const failing = makeClient({
			getBillingMe: vi
				.fn()
				.mockRejectedValueOnce(new Error('Không tải được'))
				.mockResolvedValueOnce({
					...structuredClone(baseMe),
					plan: null,
					subscription: null,
					paidThrough: null,
				}),
		});
		const { findByText, findByRole } = render(PlanScreen, {
			props: { client: failing },
		});
		expect(await findByText('Không tải được')).toBeTruthy();
		await fireEvent.click(await findByRole('button', { name: 'Thử lại' }));
		expect(await findByText('Chưa kích hoạt gói')).toBeTruthy();

		const empty = makeClient({
			getBillingPlans: vi.fn().mockResolvedValue({ plans: [], payment: null }),
		});
		const second = render(PlanScreen, { props: { client: empty } });
		expect(await second.findByText('Chưa có gói dịch vụ')).toBeTruthy();
	});
});
