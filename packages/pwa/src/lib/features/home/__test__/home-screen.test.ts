import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import type * as KernelApi from '#lib/kernel/api';
import type {
	CareTaskApiItem,
	CareTodayResponse,
	HouseholdResponse,
	NotificationsResponse,
	WeatherCurrentResponse,
} from '#lib/kernel/api';
import { appOutbox } from '#lib/offline';
import { page } from '$app/state';
import { weatherQueryOptions } from '../queries';
import HomeScreenHarness from './HomeScreenHarness.svelte';

const apiMock = vi.hoisted(() => ({
	getHousehold: vi.fn(),
	currentWeather: vi.fn(),
	listNotifications: vi.fn(),
	markNotificationRead: vi.fn(),
	markAllNotificationsRead: vi.fn(),
	getCareToday: vi.fn(),
	completeCareTask: vi.fn(),
	skipCareTask: vi.fn(),
	rescheduleCareTask: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

const householdResponse: HouseholdResponse = {
	household: {
		id: 'hh-1',
		ownerAccountId: 'acc-1',
		displayName: 'Hộ Dữ Liệu Thật',
		provinceCode: '01',
		communeCode: '00001',
		textScale: 'normal',
		voiceEnabled: true,
		notifyWeather: true,
		notifyDiagnosis: true,
		notifyCapture: true,
		reminderEnabled: true,
		quietHoursStart: null,
		quietHoursEnd: null,
		goals: [],
		sensitiveGroups: [],
		status: 'ACTIVE',
		createdAt: '2026-12-17T00:00:00.000Z',
		updatedAt: '2026-12-17T00:00:00.000Z',
	},
	consents: [],
};

const weatherResponse: WeatherCurrentResponse = {
	available: true,
	location: { provinceCode: '01', communeCode: '00001' },
	snapshot: {
		snapshotId: 'snap-1',
		location: { provinceCode: '01', communeCode: '00001' },
		observedAt: '2026-12-17T00:00:00.000Z',
		validFrom: '2026-12-17T00:00:00.000Z',
		validUntil: '2026-12-17T06:00:00.000Z',
		current: {
			temperature_2m: 24.5,
			relative_humidity_2m: 78,
			precipitation: 0.2,
			wind_speed_10m: 6.1,
		},
		hourly: [],
		daily: [],
		source: 'seed-demo',
		fetchedAt: '2026-12-17T00:00:00.000Z',
	},
	alerts: [
		{
			alertId: 'alert-1',
			type: 'HEAVY_RAIN',
			severity: 'WARNING',
			title: 'Mưa lớn tại Hà Nội',
			message: 'Kiểm tra rãnh thoát nước và che luống rau non.',
			validFrom: '2026-12-17T00:00:00.000Z',
			validTo: '2026-12-18T00:00:00.000Z',
			source: 'seed-demo',
			status: 'ACTIVE',
		},
	],
};

const careDate = '2026-12-18';

const baseCareTask: CareTaskApiItem = {
	id: 'task-water',
	taskId: 'task-water',
	planId: 'plan-1',
	unitId: 'unit-1',
	title: 'Tưới nước lần đầu',
	taskType: 'watering',
	instructions: 'Tưới nhẹ để cây bén rễ.',
	dueDate: careDate,
	dueTime: '07:00',
	status: 'PENDING',
	safetyRequired: false,
	completedEventId: null,
	completedAt: null,
	skippedReason: null,
	version: 1,
	actions: {
		action: 'COMPLETE',
		canComplete: true,
		canSkip: true,
		canReschedule: true,
		safetyFlowRequired: false,
		safetyFlowIntent: null,
	},
	unit: {
		id: 'unit-1',
		speciesId: 'CROP_CABBAGE_SWEET',
		speciesLabel: 'Cải ngọt',
		siteId: 'site-1',
		siteName: 'Luống 1',
	},
	plan: {
		id: 'plan-1',
		status: 'ACTIVE',
		unitId: 'unit-1',
		templateId: 'tpl-1',
		templateVersion: 1,
		startDate: careDate,
	},
	createdAt: '2026-12-18T00:00:00.000Z',
	updatedAt: '2026-12-18T00:00:00.000Z',
};

const safetyCareTask: CareTaskApiItem = {
	...baseCareTask,
	id: 'task-fertilize',
	taskId: 'task-fertilize',
	title: 'Bón phân đợt 1',
	taskType: 'fertilize',
	instructions: 'Chỉ thực hiện qua luồng an toàn.',
	safetyRequired: true,
	actions: {
		action: 'SAFETY_FLOW',
		canComplete: false,
		canSkip: true,
		canReschedule: true,
		safetyFlowRequired: true,
		safetyFlowIntent: 'record_input_application',
	},
};

const careTodayResponse: CareTodayResponse = {
	timezone: 'Asia/Ho_Chi_Minh',
	date: careDate,
	today: [baseCareTask],
	tomorrow: [],
	overdue: [],
};

const emptyCareTodayResponse: CareTodayResponse = {
	timezone: 'Asia/Ho_Chi_Minh',
	date: careDate,
	today: [],
	tomorrow: [],
	overdue: [],
};

const notificationsResponse: NotificationsResponse = {
	items: [
		{
			notificationId: 'noti-1',
			category: 'WEATHER_ALERT',
			priority: 'HIGH',
			title: 'Cảnh báo mưa lớn',
			body: 'Che luống rau non.',
			payloadRefs: {},
			readAt: null,
			createdAt: '2026-12-17T01:00:00.000Z',
		},
	],
	unreadCount: 1,
};

function createTestClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: 0 },
			mutations: { retry: false },
		},
	});
}

function mockSuccess(): void {
	apiMock.getHousehold.mockResolvedValue(householdResponse);
	apiMock.currentWeather.mockResolvedValue(weatherResponse);
	apiMock.listNotifications.mockResolvedValue(notificationsResponse);
	apiMock.getCareToday.mockResolvedValue(emptyCareTodayResponse);
	apiMock.completeCareTask.mockResolvedValue({
		task: { ...baseCareTask, status: 'DONE' },
		event: {
			id: 'event-1',
			eventId: 'event-1',
			eventType: 'WATERING',
			occurredAt: '2026-12-18T01:00:00.000Z',
			unitId: 'unit-1',
			siteId: 'site-1',
		},
		replayed: false,
	});
	apiMock.skipCareTask.mockResolvedValue({ ...baseCareTask, status: 'SKIPPED' });
	apiMock.rescheduleCareTask.mockResolvedValue({
		...baseCareTask,
		dueDate: '2026-12-19',
		version: 2,
	});
}

describe('HomeScreen server data', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		page.url = new URL('http://localhost/home');
		authState.session = {
			account: {
				accountId: 'acc-1',
				loginIdentifier: 'a@nomogreen.local',
				role: 'FARMER',
				status: 'ACTIVE',
			},
			household: {
				householdId: 'hh-1',
				displayName: 'Hộ Dữ Liệu Thật',
				provinceCode: '01',
				communeCode: '00001',
				textScale: 'normal',
				voiceEnabled: true,
				notifyWeather: true,
				notifyDiagnosis: true,
				notifyCapture: true,
				reminderEnabled: true,
				quietHoursStart: null,
				quietHoursEnd: null,
				goals: [],
				sensitiveGroups: [],
			},
		};
	});

	it('renders loading states without breaking layout', async () => {
		const pending = new Promise<never>(() => {});
		apiMock.getHousehold.mockReturnValue(pending);
		apiMock.currentWeather.mockReturnValue(pending);
		apiMock.listNotifications.mockReturnValue(pending);
		apiMock.getCareToday.mockReturnValue(pending);

		const { getByRole, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(getByRole('status', { name: 'Đang tải thời tiết…' })).toBeTruthy();
		expect(getByRole('status', { name: 'Đang tải nhắc chăm sóc…' })).toBeTruthy();
		expect(getByRole('heading', { name: 'Hỏi NomoGreen AI' })).toBeTruthy();
		expect(queryByText('Quét sâu bệnh')).toBeNull();
	});

	it('renders household, weather, alert and notification badge from API', async () => {
		mockSuccess();
		const { findByText, findAllByText, getByRole, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Hộ Dữ Liệu Thật')).toBeTruthy();
		expect((await findAllByText('Phúc Xá, Hà Nội')).length).toBeGreaterThan(0);
		expect(await findByText('24.5°C')).toBeTruthy();
		expect(await findByText(/Mưa lớn tại Hà Nội/)).toBeTruthy();
		expect(getByRole('button', { name: 'Thông báo, 1 tin mới' })).toBeTruthy();
		expect(queryByText('28°C')).toBeNull();
		expect(queryByText('Giá bắp cải chợ Đông Anh tăng trước Tết')).toBeNull();

		expect(apiMock.getHousehold).toHaveBeenCalledOnce();
		expect(apiMock.currentWeather).toHaveBeenCalledWith();
		await waitFor(() => expect(apiMock.getCareToday).toHaveBeenCalledOnce());
	});

	it('renders generic and per-unit weather impacts with recommendations', async () => {
		mockSuccess();
		apiMock.currentWeather.mockResolvedValue({
			...weatherResponse,
			policyVersion: 'weather-impact.v1',
			affectedUnitIds: ['unit-1'],
			impacts: [
				{
					code: 'HEAVY_RAIN.GENERIC',
					severity: 'WARNING',
					signal: 'HEAVY_RAIN',
					description: 'Mưa lớn có thể gây ngập úng cục bộ.',
					recommendation: 'Kiểm tra rãnh thoát nước và lùi hoạt động ngoài trời.',
					action: 'POSTPONE_OUTDOOR',
					policyVersion: 'weather-impact.v1',
					unitId: null,
				},
				{
					code: 'HEAVY_RAIN.CROP.LEAFY',
					severity: 'WARNING',
					signal: 'HEAVY_RAIN',
					description: 'Mưa lớn dễ làm dập lá rau ăn lá.',
					recommendation: 'Che phủ luống và tạm hoãn tưới/bón phân.',
					action: 'COVER_PLANTS',
					policyVersion: 'weather-impact.v1',
					unitId: 'unit-1',
					domain: 'CROP',
					speciesId: 'CROP_CABBAGE_SWEET',
					speciesLabel: 'Cải ngọt',
					lifecycle: 'SEEDLING',
				},
			],
		});
		const { findByText, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Tác động & khuyến nghị')).toBeTruthy();
		expect(await findByText('Toàn hộ')).toBeTruthy();
		expect(await findByText('Cải ngọt')).toBeTruthy();
		expect(await findByText('Mưa lớn có thể gây ngập úng cục bộ.')).toBeTruthy();
		expect(await findByText(/Khuyến nghị: Kiểm tra rãnh thoát nước/)).toBeTruthy();
		expect(await findByText('Mưa lớn dễ làm dập lá rau ăn lá.')).toBeTruthy();
		expect(await findByText(/Che phủ luống và tạm hoãn tưới\/bón phân/)).toBeTruthy();
		expect(queryByText('Hiện không có cảnh báo thời tiết.')).toBeNull();
	});

	it('hides weather impacts when none are returned', async () => {
		mockSuccess();
		const { findByText, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Hộ Dữ Liệu Thật')).toBeTruthy();
		expect(await findByText(/Mưa lớn tại Hà Nội/)).toBeTruthy();
		expect(queryByText('Tác động & khuyến nghị')).toBeNull();
	});

	it('shows empty states for unavailable weather and zero unread notifications', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue({
			available: false,
			reason: 'WEATHER_UNAVAILABLE',
			location: { provinceCode: '01', communeCode: '00001' },
			alerts: [],
		});
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday.mockResolvedValue(emptyCareTodayResponse);

		const { findByText, getByRole, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Chưa cập nhật được thời tiết cho địa bàn này.')).toBeTruthy();
		expect(await findByText('Hiện không có cảnh báo thời tiết.')).toBeTruthy();
		expect(await findByText('Chưa có việc chăm sóc')).toBeTruthy();
		const notificationButton = getByRole('button', { name: 'Thông báo' });
		expect(notificationButton.textContent?.trim()).toBe('');
		expect(queryByText('Tin tức nhà nông')).toBeNull();
	});

	it('shows error states with retry for weather and care', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockRejectedValue(new Error('Mất kết nối thời tiết'));
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday.mockRejectedValue(new Error('Mất kết nối chăm sóc'));

		const { findByText, findAllByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Không tải được thời tiết')).toBeTruthy();
		expect(await findByText('Không tải được nhắc chăm sóc')).toBeTruthy();
		expect((await findAllByRole('button', { name: 'Thử lại' })).length).toBe(2);
		expect(apiMock.currentWeather).toHaveBeenCalledOnce();
	});

	it('shows household error and recovers when retry succeeds', async () => {
		apiMock.getHousehold
			.mockRejectedValueOnce(new Error('Hồ sơ tạm lỗi'))
			.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue(notificationsResponse);
		apiMock.getCareToday.mockResolvedValue(emptyCareTodayResponse);

		const { findByText, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Không tải được hồ sơ hộ')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(await findByText('Hộ Dữ Liệu Thật')).toBeTruthy();
		expect(apiMock.getHousehold).toHaveBeenCalledTimes(2);
	});

	it('shows notifications error and recovers when retry succeeds', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications
			.mockRejectedValueOnce(new Error('Thông báo tạm lỗi'))
			.mockResolvedValue(notificationsResponse);
		apiMock.getCareToday.mockResolvedValue(emptyCareTodayResponse);

		const { findByText, findByRole, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Không tải được thông báo')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(await findByRole('button', { name: 'Thông báo, 1 tin mới' })).toBeTruthy();
		expect(apiMock.listNotifications).toHaveBeenCalledTimes(2);
	});

	it('renders the 3 care groups from GET /care/today and opens task detail', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		const overdueTask: CareTaskApiItem = {
			...baseCareTask,
			id: 'task-overdue',
			taskId: 'task-overdue',
			title: 'Phun phòng sâu bệnh',
			taskType: 'spray',
			dueDate: '2026-12-17',
			dueTime: null,
			status: 'OVERDUE',
			safetyRequired: true,
			actions: {
				action: 'SAFETY_FLOW',
				canComplete: false,
				canSkip: true,
				canReschedule: true,
				safetyFlowRequired: true,
				safetyFlowIntent: 'record_input_application',
			},
		};
		const tomorrowTask: CareTaskApiItem = {
			...baseCareTask,
			id: 'task-tomorrow',
			taskId: 'task-tomorrow',
			title: 'Kiểm tra cây sau trồng',
			taskType: 'check',
			dueDate: '2026-12-19',
			status: 'PENDING',
		};
		apiMock.getCareToday.mockResolvedValue({
			...emptyCareTodayResponse,
			today: [baseCareTask],
			tomorrow: [tomorrowTask],
			overdue: [overdueTask],
		});

		const { findByText, findAllByRole, findAllByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Hôm nay')).toBeTruthy();
		expect(await findByText('Ngày mai')).toBeTruthy();
		expect(await findByText('Quá hạn')).toBeTruthy();
		expect(await findByText('Tưới nước lần đầu')).toBeTruthy();
		expect(await findByText('Kiểm tra cây sau trồng')).toBeTruthy();
		expect(await findByText('Phun phòng sâu bệnh')).toBeTruthy();
		expect(await findByText('17/12/2026 · Cả ngày')).toBeTruthy();
		expect(await findAllByText('Cải ngọt · Luống 1')).toBeTruthy();

		const detailButtons = await findAllByRole('button', { name: 'Xem chi tiết' });
		await fireEvent.click(detailButtons[0]);
		const dialog = (await findAllByRole('dialog'))[0];
		expect(dialog.textContent).toContain('Tưới nước lần đầu');
		expect(dialog.textContent).toContain('Hoàn thành việc');
	});

	it('completes a normal care task through the API and refreshes the list', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday
			.mockResolvedValueOnce(careTodayResponse)
			.mockResolvedValue(emptyCareTodayResponse);

		const { findByText, findAllByRole, getByRole, queryByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Tưới nước lần đầu')).toBeTruthy();
		await fireEvent.click((await findAllByRole('button', { name: 'Xem chi tiết' }))[0]);
		await fireEvent.click(getByRole('button', { name: 'Hoàn thành việc' }));

		await waitFor(() => expect(apiMock.completeCareTask).toHaveBeenCalledOnce());
		const [taskId, body] = apiMock.completeCareTask.mock.calls[0] as [
			string,
			{ idempotencyKey?: string },
		];
		expect(taskId).toBe('task-water');
		expect(body.idempotencyKey).toEqual(expect.any(String));
		expect(await findByText('Đã hoàn thành: Tưới nước lần đầu')).toBeTruthy();
		await waitFor(() => expect(apiMock.getCareToday).toHaveBeenCalledTimes(2));
		await waitFor(() => expect(queryByText('Tưới nước lần đầu')).toBeNull());
		expect(await findByText('Chưa có việc chăm sóc')).toBeTruthy();
	});

	it('blocks generic complete for safetyRequired tasks and links to the safety flow', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday.mockResolvedValue({
			...emptyCareTodayResponse,
			today: [safetyCareTask],
		});

		const { findByText, findByRole, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Bón phân đợt 1')).toBeTruthy();
		await fireEvent.click(await findByRole('button', { name: 'Kiểm tra với AI' }));
		const dialog = getByRole('dialog');
		expect(dialog.textContent).toContain('Việc cần luồng an toàn');
		expect(dialog.textContent).not.toContain('Hoàn thành việc');
		const safetyLink = getByRole('link', { name: 'Mở luồng an toàn' });
		expect(safetyLink.getAttribute('href')).toBe('/voice');
		expect(apiMock.completeCareTask).not.toHaveBeenCalled();
	});

	it('opens the linked task detail from /home?taskId=', async () => {
		page.url = new URL('http://localhost/home?taskId=task-water');
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday.mockResolvedValue(careTodayResponse);

		const { findByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		const dialog = await findByRole('dialog');
		expect(dialog.textContent).toContain('Tưới nước lần đầu');
		expect(dialog.textContent).toContain('Hoàn thành việc');
	});

	it('shows a warning when /home?taskId= no longer exists in care today', async () => {
		page.url = new URL('http://localhost/home?taskId=task-missing');
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday.mockResolvedValue(careTodayResponse);

		const { findByText } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Không tìm thấy việc cần mở')).toBeTruthy();
	});

	it('skips and reschedules care tasks with the API payloads', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday
			.mockResolvedValueOnce(careTodayResponse)
			.mockResolvedValueOnce(careTodayResponse)
			.mockResolvedValueOnce(careTodayResponse);

		const skipRender = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await skipRender.findByText('Tưới nước lần đầu')).toBeTruthy();
		await fireEvent.click((await skipRender.findAllByRole('button', { name: 'Xem chi tiết' }))[0]);
		await fireEvent.input(skipRender.getByLabelText('Lý do bỏ qua (không bắt buộc)'), {
			target: { value: 'Trời mưa nên chưa tưới' },
		});
		await fireEvent.click(skipRender.getByRole('button', { name: 'Bỏ qua việc này' }));
		await waitFor(() =>
			expect(apiMock.skipCareTask).toHaveBeenCalledWith('task-water', {
				reason: 'Trời mưa nên chưa tưới',
				idempotencyKey: 'care-skip-task-water-v1',
			}),
		);
		expect(await skipRender.findByText('Đã bỏ qua: Tưới nước lần đầu')).toBeTruthy();

		apiMock.getCareToday.mockResolvedValueOnce(careTodayResponse);
		const rescheduleRender = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});
		expect(await rescheduleRender.findByText('Tưới nước lần đầu')).toBeTruthy();
		await fireEvent.click(
			(await rescheduleRender.findAllByRole('button', { name: 'Xem chi tiết' }))[0],
		);
		await fireEvent.click(rescheduleRender.getByRole('button', { name: 'Dời lịch sang' }));
		await fireEvent.click(rescheduleRender.getByRole('button', { name: 'Xong' }));
		await fireEvent.click(rescheduleRender.getByRole('button', { name: /^Dời lịch$/ }));
		await waitFor(() =>
			expect(apiMock.rescheduleCareTask).toHaveBeenCalledWith('task-water', {
				dueDate: '2026-12-18',
				dueTime: '07:00',
				expectedVersion: 1,
				idempotencyKey: 'care-reschedule-task-water-v1-2026-12-18-07:00',
			}),
		);
		expect(await rescheduleRender.findByText('Đã dời lịch: Tưới nước lần đầu')).toBeTruthy();
	});

	it('shows action error with retry and reuses the complete idempotency key', async () => {
		apiMock.getHousehold.mockResolvedValue(householdResponse);
		apiMock.currentWeather.mockResolvedValue(weatherResponse);
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMock.getCareToday
			.mockResolvedValueOnce(careTodayResponse)
			.mockResolvedValue(emptyCareTodayResponse);
		apiMock.completeCareTask
			.mockRejectedValueOnce(new Error('Mạng chập chờn'))
			.mockResolvedValueOnce({
				task: { ...baseCareTask, status: 'DONE' },
				event: null,
				replayed: false,
			});

		const { findByText, findAllByRole, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect(await findByText('Tưới nước lần đầu')).toBeTruthy();
		await fireEvent.click((await findAllByRole('button', { name: 'Xem chi tiết' }))[0]);
		await fireEvent.click(getByRole('button', { name: 'Hoàn thành việc' }));
		expect(await findByText('Chưa thực hiện được thao tác')).toBeTruthy();
		expect(await findByText('Mạng chập chờn')).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		await waitFor(() => expect(apiMock.completeCareTask).toHaveBeenCalledTimes(2));
		const first = apiMock.completeCareTask.mock.calls[0]?.[1] as { idempotencyKey: string };
		const second = apiMock.completeCareTask.mock.calls[1]?.[1] as { idempotencyKey: string };
		expect(second.idempotencyKey).toBe(first.idempotencyKey);
	});

	it('queues care completion offline and syncs exactly once when online', async () => {
		const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		try {
			apiMock.getHousehold.mockResolvedValue(householdResponse);
			apiMock.currentWeather.mockResolvedValue(weatherResponse);
			apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
			apiMock.getCareToday
				.mockResolvedValueOnce(careTodayResponse)
				.mockResolvedValue(emptyCareTodayResponse);
			apiMock.completeCareTask.mockResolvedValue({
				task: { ...baseCareTask, status: 'DONE' },
				event: null,
				replayed: false,
			});

			const { findByText, findByRole, getAllByText, getByRole, queryByText } = render(
				HomeScreenHarness,
				{ props: { client: createTestClient() } },
			);

			expect(await findByText('Tưới nước lần đầu')).toBeTruthy();
			await fireEvent.click(await findByRole('button', { name: 'Xem chi tiết' }));
			expect(
				getAllByText(/Chưa có mạng — thao tác sẽ được lưu vào hàng đợi/).length,
			).toBeGreaterThan(0);
			const completeButton = getByRole('button', {
				name: 'Hoàn thành việc',
			}) as HTMLButtonElement;
			expect(completeButton.disabled).toBe(false);

			await fireEvent.click(completeButton);

			expect(apiMock.completeCareTask).not.toHaveBeenCalled();
			expect(await findByText('Đã xếp hàng hoàn thành: Tưới nước lần đầu')).toBeTruthy();
			expect(await findByText('Hoàn thành: Tưới nước lần đầu')).toBeTruthy();

			onlineSpy.mockReturnValue(true);
			await appOutbox.drain();

			await waitFor(() => expect(apiMock.completeCareTask).toHaveBeenCalledOnce());
			expect(apiMock.completeCareTask).toHaveBeenCalledWith('task-water', {
				idempotencyKey: 'care-complete-task-water-v1',
			});
			await waitFor(() => expect(apiMock.getCareToday).toHaveBeenCalledTimes(2));
			await waitFor(() => expect(queryByText('Tưới nước lần đầu')).toBeNull());
			expect(apiMock.getCareToday).toHaveBeenCalledTimes(2);
		} finally {
			onlineSpy.mockRestore();
			await appOutbox.clear();
		}
	});

	it('queues skip reason and reschedule payloads offline without calling the API', async () => {
		const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		try {
			apiMock.getHousehold.mockResolvedValue(householdResponse);
			apiMock.currentWeather.mockResolvedValue(weatherResponse);
			apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
			apiMock.getCareToday.mockResolvedValue(careTodayResponse);

			const skipRender = render(HomeScreenHarness, {
				props: { client: createTestClient() },
			});
			expect(await skipRender.findByText('Tưới nước lần đầu')).toBeTruthy();
			await fireEvent.click(
				(await skipRender.findAllByRole('button', { name: 'Xem chi tiết' }))[0],
			);
			await fireEvent.input(skipRender.getByLabelText('Lý do bỏ qua (không bắt buộc)'), {
				target: { value: 'Trời mưa nên chưa tưới' },
			});
			await fireEvent.click(skipRender.getByRole('button', { name: 'Bỏ qua việc này' }));
			await waitFor(() => expect(appOutbox.list()).toHaveLength(1));
			expect(appOutbox.list()[0]).toMatchObject({
				modality: 'care',
				payloadKind: 'care_task',
				payload: {
					kind: 'care_task',
					action: 'skip',
					taskId: 'task-water',
					taskTitle: 'Tưới nước lần đầu',
					reason: 'Trời mưa nên chưa tưới',
				},
			});
			expect(apiMock.skipCareTask).not.toHaveBeenCalled();
			await appOutbox.clear();

			const rescheduleRender = render(HomeScreenHarness, {
				props: { client: createTestClient() },
			});
			expect(await rescheduleRender.findByText('Tưới nước lần đầu')).toBeTruthy();
			await fireEvent.click(
				(await rescheduleRender.findAllByRole('button', { name: 'Xem chi tiết' }))[0],
			);
			await fireEvent.click(rescheduleRender.getByRole('button', { name: 'Dời lịch sang' }));
			await fireEvent.click(rescheduleRender.getByRole('button', { name: 'Xong' }));
			await fireEvent.click(rescheduleRender.getByRole('button', { name: /^Dời lịch$/ }));
			await waitFor(() => expect(appOutbox.list()).toHaveLength(1));
			expect(appOutbox.list()[0]).toMatchObject({
				modality: 'care',
				payloadKind: 'care_task',
				payload: {
					kind: 'care_task',
					action: 'reschedule',
					taskId: 'task-water',
					taskTitle: 'Tưới nước lần đầu',
					dueDate: '2026-12-18',
					dueTime: '07:00',
					expectedVersion: 1,
				},
			});
			expect(apiMock.rescheduleCareTask).not.toHaveBeenCalled();
		} finally {
			onlineSpy.mockRestore();
			await appOutbox.clear();
		}
	});

	it('renders 3 bottom-nav items and the AI entry links', async () => {
		mockSuccess();
		const { findByRole, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		const nav = await findByRole('navigation', { name: 'Điều hướng chính' });
		expect(
			within(nav)
				.getAllByRole('button')
				.map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim()),
		).toEqual(['Trang chủ', 'Hỏi AI', 'Hồ sơ sản xuất']);

		expect(getByRole('link', { name: 'Hồ sơ cá nhân' }).getAttribute('href')).toBe('/profile');
		expect(await findByRole('link', { name: 'Xem 7 ngày' })).toBeTruthy();
		expect(getByRole('link', { name: 'Xem 7 ngày' }).getAttribute('href')).toBe('/weather');
		expect(getByRole('textbox', { name: 'Nhập câu hỏi cho NomoGreen' })).toBeTruthy();
		expect(getByRole('link', { name: /^Nói$/ }).getAttribute('href')).toBe('/voice');
		expect(getByRole('link', { name: 'Quét ảnh' }).getAttribute('href')).toBe(
			'/diagnosis?field=crop',
		);
		expect(getByRole('link', { name: 'Lịch sử hỏi đáp' }).getAttribute('href')).toBe(
			'/voice?history=1',
		);
		expect(getByRole('link', { name: 'Lịch sử quét' }).getAttribute('href')).toBe(
			'/diagnosis?view=history',
		);
		expect(getByRole('button', { name: 'Trồng trọt' }).getAttribute('aria-pressed')).toBe('true');
		expect(getByRole('button', { name: 'Chăn nuôi' })).toBeTruthy();
		expect(getByRole('button', { name: 'Thủy sản' })).toBeTruthy();
		expect(getByRole('link', { name: 'Lá cà chua bị vàng là sao?' })).toBeTruthy();
		expect(document.querySelector('a[href="/ai"]')).toBeNull();
	});

	it('passes the selected domain and route field into AI links', async () => {
		mockSuccess();
		const { findByRole, getByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		await findByRole('navigation', { name: 'Điều hướng chính' });
		await fireEvent.click(getByRole('button', { name: 'Chăn nuôi' }));
		expect(getByRole('button', { name: 'Chăn nuôi' }).getAttribute('aria-pressed')).toBe('true');
		expect(getByRole('link', { name: 'Quét ảnh' }).getAttribute('href')).toBe(
			'/diagnosis?field=livestock',
		);
		const suggested = getByRole('link', { name: 'Lá cà chua bị vàng là sao?' }).getAttribute(
			'href',
		);
		const suggestionParams = new URLSearchParams(suggested?.split('?')[1] ?? '');
		expect(suggestionParams.get('q')).toBe('Lá cà chua bị vàng là sao?');
		expect(suggestionParams.get('field')).toBe('livestock');
	});

	it('uses the /home/[field] route domain as the initial field', async () => {
		page.url = new URL('http://localhost/home/aquaculture');
		mockSuccess();
		const { findByRole } = render(HomeScreenHarness, {
			props: { client: createTestClient() },
		});

		expect((await findByRole('button', { name: 'Thủy sản' })).getAttribute('aria-pressed')).toBe(
			'true',
		);
	});

	it('refreshes weather hourly through query options', () => {
		expect(weatherQueryOptions('hh-1').refetchInterval).toBe(60 * 60 * 1000);
	});
});
