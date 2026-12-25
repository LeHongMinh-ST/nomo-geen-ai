import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/kernel/api';
import { page } from '$app/state';
import type { AdminClient } from '../admin-client';
import AdminHouseholdsScreen from '../components/AdminHouseholdsScreen.svelte';
import AdminPlansScreen from '../components/AdminPlansScreen.svelte';
import AdminSubscriptionsScreen from '../components/AdminSubscriptionsScreen.svelte';
import type {
	AdminHouseholdDetail,
	AdminHouseholdsPage,
	AdminPlan,
	AdminSubscriptionItem,
	AdminSubscriptionsPage,
} from '../types';

const pendingItem: AdminSubscriptionItem = {
	id: 'sub-pending',
	householdId: 'hh-1',
	household: {
		id: 'hh-1',
		displayName: 'Hộ Lan',
		loginIdentifier: '0912345678',
		email: 'lan@example.com',
		phone: '0912345678',
	},
	transferContent: 'NOMO12345678',
	planId: 'plan-co-ban',
	planName: 'Cơ bản',
	planCode: 'CO-BAN',
	months: 1,
	carriedMonths: 0,
	priceVnd: 29000,
	amountVnd: null,
	status: 'PENDING',
	startsOn: null,
	expiresOn: null,
	note: null,
	decidedAt: null,
	cancelNote: null,
	canceledAt: null,
	createdAt: '2026-12-24T03:00:00.000Z',
	lastApproved: null,
};

const pendingPage: AdminSubscriptionsPage = {
	items: [pendingItem],
	page: 1,
	limit: 10,
	total: 1,
	counts: { pending: 1, active: 2, attention: 3 },
};

const plans: AdminPlan[] = [
	{
		id: 'plan-co-ban',
		code: 'CO-BAN',
		name: 'Cơ bản',
		description: null,
		monthlyPriceVnd: 29000,
		questionLimit: 70,
		scanLimit: 50,
		status: 'ACTIVE',
		householdCount: 3,
	},
	{
		id: 'plan-nang-cao',
		code: 'NANG-CAO',
		name: 'Nâng cao',
		description: null,
		monthlyPriceVnd: 49000,
		questionLimit: 130,
		scanLimit: 80,
		status: 'RETIRED',
		householdCount: 0,
	},
];

const householdDetail: AdminHouseholdDetail = {
	household: {
		id: 'hh-1',
		displayName: 'Hộ Lan',
		loginIdentifier: '0912345678',
		email: 'lan@example.com',
		phone: '0912345678',
		transferContent: 'NOMO12345678',
	},
	snapshot: {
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
			id: 'sub-active',
			startsOn: '2026-12-01',
			expiresOn: '2026-12-31',
		},
		paidThrough: '2026-12-31',
		usage: {
			QUESTION: {
				kind: 'QUESTION',
				used: 12,
				limit: 70,
				resetsOn: '2027-01-01',
			},
			SCAN: {
				kind: 'SCAN',
				used: 4,
				limit: 50,
				resetsOn: '2027-01-01',
			},
		},
	},
	pending: null,
	subscriptions: [
		{
			id: 'sub-active',
			planId: 'plan-co-ban',
			planName: 'Cơ bản',
			planCode: 'CO-BAN',
			months: 1,
			carriedMonths: 0,
			priceVnd: 29000,
			amountVnd: 29000,
			status: 'ACTIVE',
			startsOn: '2026-12-01',
			expiresOn: '2026-12-31',
			note: null,
			decidedAt: '2026-12-01T03:00:00.000Z',
			cancelNote: null,
			canceledAt: null,
			createdAt: '2026-12-01T03:00:00.000Z',
		},
	],
	plans: [
		{
			plan: {
				id: 'plan-co-ban',
				code: 'CO-BAN',
				name: 'Cơ bản',
				monthlyPriceVnd: 29000,
				questionLimit: 70,
				scanLimit: 50,
			},
			preview: {
				startsOn: '2026-12-25',
				carriedMonths: 2,
				dropsCurrentPlan: true,
			},
		},
	],
};

function subscriptionsClient(overrides: Record<string, unknown> = {}) {
	const listSubscriptions = vi.fn().mockResolvedValue(structuredClone(pendingPage));
	const listPlans = vi.fn().mockResolvedValue(structuredClone(plans));
	const approveSubscription = vi.fn().mockResolvedValue({
		...pendingItem,
		status: 'ACTIVE',
	});
	const rejectSubscription = vi.fn().mockResolvedValue({
		...pendingItem,
		status: 'REJECTED',
	});
	const client = {
		listSubscriptions,
		listPlans,
		approveSubscription,
		rejectSubscription,
		...overrides,
	} as unknown as AdminClient;
	return {
		client,
		listSubscriptions,
		listPlans,
		approveSubscription,
		rejectSubscription,
	};
}

describe('AdminSubscriptionsScreen', () => {
	beforeEach(() => {
		page.url = new URL('http://localhost/admin');
	});

	it('renders counts, opens approve dialog prefilled, warns on another amount and calls API', async () => {
		const mocks = subscriptionsClient();
		const { findByText, findByRole, getByRole, queryByRole } = render(AdminSubscriptionsScreen, {
			props: { client: mocks.client },
		});

		expect(await findByText('Hộ Lan')).toBeTruthy();
		expect(getByRole('tab', { name: 'Chờ duyệt (1)' })).toBeTruthy();
		expect(getByRole('tab', { name: 'Đang dùng (2)' })).toBeTruthy();
		expect(getByRole('tab', { name: 'Cần xử lý (3)' })).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Duyệt' }));
		expect(await findByRole('dialog', { name: 'Duyệt yêu cầu' })).toBeTruthy();
		expect(getByRole('spinbutton', { name: /Số tiền đã nhận/ })).toHaveProperty('value', '29000');
		await fireEvent.input(getByRole('spinbutton', { name: /Số tiền đã nhận/ }), {
			target: { value: '30000' },
		});
		expect(await findByText('Số tiền nhận khác số phải thu (29.000 ₫).')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xác nhận duyệt' }));
		await waitFor(() =>
			expect(mocks.approveSubscription).toHaveBeenCalledWith('sub-pending', {
				planId: 'plan-co-ban',
				months: 1,
				priceVnd: 29000,
				amountVnd: 30000,
			}),
		);
		expect(mocks.listSubscriptions).toHaveBeenCalledTimes(2);
		expect(queryByRole('dialog')).toBeNull();
	});

	it('closes the dialog, reloads and shows the mapped 409 error', async () => {
		const approveSubscription = vi
			.fn()
			.mockRejectedValue(
				new ApiError(
					'SUBSCRIPTION_CHANGED',
					'Yêu cầu vừa được thay đổi. Vui lòng kiểm tra lại.',
					409,
				),
			);
		const mocks = subscriptionsClient({ approveSubscription });
		const { findByText, findByRole, getByRole } = render(AdminSubscriptionsScreen, {
			props: { client: mocks.client },
		});
		await findByText('Hộ Lan');
		await fireEvent.click(getByRole('button', { name: 'Duyệt' }));
		await fireEvent.click(await findByRole('button', { name: 'Xác nhận duyệt' }));
		expect(await findByText('Yêu cầu vừa được thay đổi. Vui lòng kiểm tra lại.')).toBeTruthy();
		await waitFor(() => expect(mocks.listSubscriptions).toHaveBeenCalledTimes(2));
		expect(approveSubscription).toHaveBeenCalledOnce();
	});

	it('requires a reason before rejecting and then submits the note', async () => {
		const mocks = subscriptionsClient();
		const { findByText, findByRole, getByRole } = render(AdminSubscriptionsScreen, {
			props: { client: mocks.client },
		});
		await findByText('Hộ Lan');
		await fireEvent.click(getByRole('button', { name: 'Từ chối' }));
		expect(await findByRole('dialog', { name: 'Từ chối yêu cầu' })).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xác nhận từ chối' }));
		expect(await findByText('Cần ghi rõ lý do.')).toBeTruthy();
		expect(mocks.rejectSubscription).not.toHaveBeenCalled();

		await fireEvent.input(getByRole('textbox', { name: /Lý do từ chối/ }), {
			target: { value: 'Chưa thấy tiền' },
		});
		await fireEvent.click(getByRole('button', { name: 'Xác nhận từ chối' }));
		await waitFor(() =>
			expect(mocks.rejectSubscription).toHaveBeenCalledWith('sub-pending', {
				note: 'Chưa thấy tiền',
			}),
		);
	});

	it('renders loading error with retry and empty state', async () => {
		const listSubscriptions = vi
			.fn()
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce({
				items: [],
				page: 1,
				limit: 10,
				total: 0,
				counts: { pending: 0, active: 0, attention: 0 },
			});
		const mocks = subscriptionsClient({ listSubscriptions });
		const { findByText, findByRole } = render(AdminSubscriptionsScreen, {
			props: { client: mocks.client },
		});
		expect(
			await findByText(
				'Chưa tải được danh sách thuê bao. Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.',
			),
		).toBeTruthy();
		await fireEvent.click(await findByRole('button', { name: 'Thử lại' }));
		expect(await findByText('Không có yêu cầu chờ duyệt')).toBeTruthy();
	});

	it('loads the initial query view, plan and search from the URL', async () => {
		page.url = new URL('http://localhost/admin?view=attention&planId=plan-co-ban&search=0912');
		const mocks = subscriptionsClient();
		const { findByText } = render(AdminSubscriptionsScreen, {
			props: { client: mocks.client },
		});
		await findByText('Hộ Lan');
		expect(mocks.listSubscriptions).toHaveBeenCalledWith(
			expect.objectContaining({
				view: 'attention',
				planId: 'plan-co-ban',
				search: '0912',
				page: 1,
				limit: 10,
			}),
		);
	});
});

describe('AdminPlansScreen', () => {
	it('lists plans with a link filtered by plan household count', async () => {
		const listPlans = vi.fn().mockResolvedValue(structuredClone(plans));
		const client = { listPlans } as unknown as AdminClient;
		const { findByText, getByRole, getAllByRole } = render(AdminPlansScreen, {
			props: { client },
		});
		expect(await findByText('Cơ bản')).toBeTruthy();
		expect(getByRole('link', { name: 'Thêm gói' }).getAttribute('href')).toBe('/admin/plans/new');
		expect(getByRole('link', { name: '3' }).getAttribute('href')).toBe('/admin?planId=plan-co-ban');
		expect(getAllByRole('link', { name: 'Sửa' })[0]?.getAttribute('href')).toBe(
			'/admin/plans/plan-co-ban',
		);
	});

	it('shows the empty state', async () => {
		const client = {
			listPlans: vi.fn().mockResolvedValue([]),
		} as unknown as AdminClient;
		const { findByText } = render(AdminPlansScreen, {
			props: { client },
		});
		expect(await findByText('Chưa có gói dịch vụ')).toBeTruthy();
	});

	it('paginates the plan list 10 per page with page numbers', async () => {
		const manyPlans: AdminPlan[] = Array.from({ length: 11 }, (_, index) => ({
			...plans[0],
			id: `plan-${index + 1}`,
			code: `PLAN-${index + 1}`,
			name: `Gói ${index + 1}`,
			householdCount: index,
		}));
		const client = {
			listPlans: vi.fn().mockResolvedValue(manyPlans),
		} as unknown as AdminClient;
		const { findByText, findByRole, getByRole, getByText, queryByText } = render(AdminPlansScreen, {
			props: { client },
		});
		expect(await findByText('Gói 1')).toBeTruthy();
		expect(await findByText('Gói 10')).toBeTruthy();
		expect(queryByText('Gói 11')).toBeNull();
		expect(getByText('Trang 1/2 · 11 mục')).toBeTruthy();
		expect(getByRole('button', { name: '1' }).getAttribute('aria-current')).toBe('page');
		await fireEvent.click(getByRole('button', { name: '2' }));
		expect(await findByText('Gói 11')).toBeTruthy();
		expect(queryByText('Gói 1')).toBeNull();
		expect(getByText('Trang 2/2 · 11 mục')).toBeTruthy();
		expect(getByRole('button', { name: '2' }).getAttribute('aria-current')).toBe('page');
		await fireEvent.click(await findByRole('button', { name: 'Trang trước' }));
		expect(await findByText('Gói 1')).toBeTruthy();
	});
});

describe('AdminHouseholdsScreen', () => {
	const householdsPage: AdminHouseholdsPage = {
		items: [
			{
				id: 'hh-1',
				displayName: 'Hộ Lan',
				loginIdentifier: '0912345678',
				email: 'lan@example.com',
				phone: '0912345678',
				transferContent: 'NOMO12345678',
				snapshot: structuredClone(householdDetail.snapshot),
			},
		],
		page: 1,
		limit: 10,
		total: 1,
	};

	function householdsClient(detail = structuredClone(householdDetail)) {
		const listHouseholds = vi.fn().mockResolvedValue(structuredClone(householdsPage));
		const getHousehold = vi.fn().mockResolvedValue(detail);
		const assignSubscription = vi.fn().mockResolvedValue({
			...pendingItem,
			status: 'ACTIVE',
		});
		const client = {
			listHouseholds,
			getHousehold,
			assignSubscription,
		} as unknown as AdminClient;
		return { client, listHouseholds, getHousehold, assignSubscription };
	}

	it('shows email and phone, sets start date and calculated end date, then assigns', async () => {
		const mocks = householdsClient();
		const { findByText, findByRole, getByRole, getByLabelText, getByText } = render(
			AdminHouseholdsScreen,
			{ props: { client: mocks.client } },
		);
		expect(await findByText('Hộ Lan')).toBeTruthy();
		expect(getByText('lan@example.com')).toBeTruthy();
		expect(getByText('0912345678')).toBeTruthy();
		expect(getByRole('button', { name: 'Hộ Lan' })).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		expect(await findByRole('heading', { name: 'Gói hiện tại' })).toBeTruthy();
		expect(getByRole('heading', { name: 'Hộ Lan' })).toBeTruthy();
		expect(getByRole('spinbutton', { name: /Số tiền đã nhận/ })).toHaveProperty('value', '29000');
		expect(getByLabelText(/Ngày bắt đầu/)).toHaveProperty('value', '2026-12-25');
		expect(getByText('Ngày kết thúc: 24/03/2027')).toBeTruthy();
		await fireEvent.input(getByLabelText(/Ngày bắt đầu/), {
			target: { value: '2026-12-24' },
		});
		expect(getByText('Ngày kết thúc: 23/01/2027')).toBeTruthy();
		expect(getByRole('button', { name: 'Lưu gói cho người dùng' })).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Lưu gói cho người dùng' }));
		await waitFor(() =>
			expect(mocks.assignSubscription).toHaveBeenCalledWith('hh-1', {
				planId: 'plan-co-ban',
				months: 1,
				amountVnd: 29000,
				mode: 'CUSTOM',
				startsOn: '2026-12-24',
			}),
		);
	});

	it('preselects the plan the household is currently on', async () => {
		const nangCaoDetail = structuredClone(householdDetail);
		nangCaoDetail.snapshot.plan = {
			...nangCaoDetail.plans[0].plan,
			description: null,
			status: 'ACTIVE',
			id: 'plan-nang-cao',
			code: 'NANG-CAO',
			name: 'Nâng cao',
			monthlyPriceVnd: 49000,
			questionLimit: 130,
			scanLimit: 80,
		};
		nangCaoDetail.subscriptions = [
			{
				...nangCaoDetail.subscriptions[0],
				planId: 'plan-nang-cao',
				planName: 'Nâng cao',
				planCode: 'NANG-CAO',
				priceVnd: 49000,
				amountVnd: 49000,
			},
		];
		nangCaoDetail.plans = [
			...nangCaoDetail.plans,
			{
				plan: {
					id: 'plan-nang-cao',
					code: 'NANG-CAO',
					name: 'Nâng cao',
					monthlyPriceVnd: 49000,
					questionLimit: 130,
					scanLimit: 80,
				},
				preview: {
					startsOn: '2027-01-01',
					carriedMonths: 0,
					dropsCurrentPlan: false,
				},
			},
		];
		const mocks = householdsClient(nangCaoDetail);
		const { findByText, findByRole, getByLabelText, getByRole } = render(AdminHouseholdsScreen, {
			props: { client: mocks.client },
		});
		await findByText('Hộ Lan');
		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		expect(await findByRole('heading', { name: 'Gói hiện tại' })).toBeTruthy();
		expect((getByLabelText(/Chọn gói/) as HTMLSelectElement).value).toBe('plan-nang-cao');
		expect(getByRole('spinbutton', { name: /Số tiền đã nhận/ })).toHaveProperty('value', '49000');
		expect(getByLabelText(/Ngày bắt đầu/)).toHaveProperty('value', '2027-01-01');
		await fireEvent.click(getByRole('button', { name: 'Lưu gói cho người dùng' }));
		await waitFor(() =>
			expect(mocks.assignSubscription).toHaveBeenCalledWith('hh-1', {
				planId: 'plan-nang-cao',
				months: 1,
				amountVnd: 49000,
				mode: 'CUSTOM',
				startsOn: '2027-01-01',
			}),
		);
	});

	it('extends the current subscription by additional months and recalculates the end date', async () => {
		const mocks = householdsClient();
		const { findByText, getByText, getByLabelText, getByRole } = render(AdminHouseholdsScreen, {
			props: { client: mocks.client },
		});
		await findByText('Hộ Lan');
		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		await fireEvent.change(getByLabelText('Thao tác'), {
			target: { value: 'EXTEND' },
		});
		expect(getByLabelText(/Chọn gói/)).toHaveProperty('disabled', true);
		expect(getByLabelText(/Ngày bắt đầu/)).toHaveProperty('value', '2026-12-01');
		expect(getByText('Ngày kết thúc: 31/01/2027')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Mua thêm cho người dùng' }));
		await waitFor(() =>
			expect(mocks.assignSubscription).toHaveBeenCalledWith('hh-1', {
				planId: 'plan-co-ban',
				months: 1,
				amountVnd: 29000,
				mode: 'EXTEND',
			}),
		);
	});

	it('guides to the pending request instead of allowing assignment', async () => {
		const pendingDetail = {
			...structuredClone(householdDetail),
			pending: {
				id: 'sub-pending',
				planId: 'plan-co-ban',
				planName: 'Cơ bản',
				months: 1,
				priceVnd: 29000,
				createdAt: '2026-12-24T03:00:00.000Z',
			},
		};
		const mocks = householdsClient(pendingDetail);
		const { findByText, findByRole, getByRole, queryByRole } = render(AdminHouseholdsScreen, {
			props: { client: mocks.client },
		});
		await findByText('Hộ Lan');
		await fireEvent.click(getByRole('button', { name: 'Xem chi tiết' }));
		expect(await findByText('Người dùng đang có yêu cầu chờ duyệt')).toBeTruthy();
		const pendingLink = await findByRole('link', {
			name: 'Xử lý yêu cầu chờ duyệt',
		});
		expect(pendingLink.getAttribute('href')).toBe('/admin?view=pending&search=0912345678');
		expect(queryByRole('button', { name: 'Lưu gói cho người dùng' })).toBeNull();
		expect(mocks.assignSubscription).not.toHaveBeenCalled();
	});

	it('shows list error with retry and empty result', async () => {
		const listHouseholds = vi
			.fn()
			.mockRejectedValueOnce(new Error('Không tải được'))
			.mockResolvedValueOnce({ items: [], page: 1, limit: 10, total: 0 });
		const client = { listHouseholds } as unknown as AdminClient;
		const { findByText, findByRole } = render(AdminHouseholdsScreen, {
			props: { client },
		});
		expect(await findByText('Chưa tải được danh sách người dùng. Không tải được')).toBeTruthy();
		await fireEvent.click(await findByRole('button', { name: 'Thử lại' }));
		expect(await findByText('Không tìm thấy người dùng phù hợp')).toBeTruthy();
	});
});
