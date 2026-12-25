import { QueryClient } from '@tanstack/svelte-query';
import { render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';

const task = (id: string, title: string) => ({
	id,
	title,
	taskType: 'check',
	dueDate: '2026-12-22',
	dueTime: '07:00',
	status: 'PENDING',
});
const careToday = {
	date: '2026-12-22',
	today: [],
	overdue: [task('t1', 'Kiểm tra độ ẩm đất')],
	tomorrow: [task('t2', 'Gieo hạt')],
};
const goto = vi.fn();
vi.mock('$app/navigation', () => ({
	goto: (...args: unknown[]) => goto(...args),
}));
const apiMocks = vi.hoisted(() => ({
	currentWeather: vi.fn(),
	listNotifications: vi.fn(),
	getCareToday: vi.fn(),
}));
vi.mock('#lib/kernel/api', () => ({
	api: apiMocks,
	apiErrorMessage: () => '',
}));
vi.mock('#lib/features/auth', () => ({
	authState: {
		session: {
			household: {
				householdId: 'hh-a',
				provinceCode: '01',
				communeCode: '00004',
				displayName: 'Nguyễn Văn A',
			},
		},
	},
	refreshHousehold: vi.fn().mockResolvedValue(undefined),
}));

import WeatherScreen from '../components/WeatherScreen.svelte';
import HomeScreenHarness from './HomeScreenHarness.svelte';

function createClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: 5 * 60_000 },
		},
	});
}

const geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

describe('HomeScreen notification deep link', () => {
	afterEach(() => {
		if (geolocationDescriptor) {
			Object.defineProperty(navigator, 'geolocation', geolocationDescriptor);
		} else {
			Reflect.deleteProperty(navigator, 'geolocation');
		}
	});

	beforeEach(() => {
		goto.mockReset();
		vi.clearAllMocks();
		apiMocks.currentWeather.mockResolvedValue({ available: false });
		apiMocks.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		apiMocks.getCareToday.mockImplementation(async () => careToday);
		page.url = new URL('http://localhost/home');
	});

	it('forwards a taskId deep link to /farm?taskId=', async () => {
		page.url = new URL('http://localhost/home?taskId=task-water');
		render(HomeScreenHarness, { props: { client: createClient() } });

		await waitFor(() => {
			expect(goto).toHaveBeenCalledWith('/farm?taskId=task-water', {
				replaceState: true,
			});
		});
	});

	it('shows overdue and tomorrow work even when today is free', async () => {
		render(HomeScreenHarness, { props: { client: createClient() } });
		expect(await screen.findByText('Kiểm tra độ ẩm đất')).toBeTruthy();
		expect(screen.getByText('Quá hạn')).toBeTruthy();
		expect(screen.getByText('Ngày mai')).toBeTruthy();
		expect(screen.getByText('Gieo hạt')).toBeTruthy();
		expect(screen.queryByText('Hôm nay')).toBeNull();
	});

	it('shows household weather while the GPS permission prompt is still pending', async () => {
		Object.defineProperty(navigator, 'geolocation', {
			configurable: true,
			value: { getCurrentPosition: vi.fn() },
		});
		apiMocks.currentWeather.mockResolvedValue({
			available: true,
			location: { provinceCode: '01', communeCode: '00004' },
			snapshot: {
				snapshotId: 'weather-1',
				location: { provinceCode: '01', communeCode: '00004' },
				observedAt: '2026-12-22T10:00:00.000Z',
				validFrom: '2026-12-22T10:00:00.000Z',
				validUntil: '2026-12-22T12:00:00.000Z',
				current: {
					temperature_2m: 24.5,
					relative_humidity_2m: 70,
					precipitation: 0,
					wind_speed_10m: 5,
				},
				hourly: [],
				daily: [],
				source: 'open-meteo',
				fetchedAt: '2026-12-22T10:00:00.000Z',
			},
			alerts: [],
		});

		render(HomeScreenHarness, { props: { client: createClient() } });

		await waitFor(() => expect(apiMocks.currentWeather).toHaveBeenCalledTimes(1));
		expect(await screen.findByText('24.5°C')).toBeTruthy();
	});

	it('shows skeletons until weather and care have loaded', async () => {
		let sendWeather = (_: unknown) => {};
		let sendCare = (_: unknown) => {};
		apiMocks.currentWeather.mockReturnValue(
			new Promise((resolve) => {
				sendWeather = resolve;
			}),
		);
		apiMocks.getCareToday.mockReturnValue(
			new Promise((resolve) => {
				sendCare = resolve;
			}),
		);
		render(HomeScreenHarness, { props: { client: createClient() } });

		expect(screen.getByRole('status', { name: 'Đang tải thời tiết' })).toBeTruthy();
		expect(screen.getByRole('status', { name: 'Đang tải lịch chăm sóc' })).toBeTruthy();
		expect(screen.queryByText(/--|Chưa có việc chăm sóc/)).toBeNull();

		await waitFor(() => expect(apiMocks.currentWeather).toHaveBeenCalled());
		sendWeather({ available: false });
		sendCare(careToday);
		expect(await screen.findByText('Kiểm tra độ ẩm đất')).toBeTruthy();
		await waitFor(() => expect(screen.queryByRole('status', { name: /Đang tải/ })).toBeNull());
	});

	it('says care failed to load instead of claiming there is no work', async () => {
		apiMocks.getCareToday.mockRejectedValue(new Error('down'));
		render(HomeScreenHarness, { props: { client: createClient() } });
		expect(await screen.findByText(/Chưa tải được lịch chăm sóc/)).toBeTruthy();
		expect(screen.queryByText(/Chưa có việc chăm sóc/)).toBeNull();
	});

	it('reuses cached weather, care and notifications when Home remounts', async () => {
		const client = createClient();
		const first = render(HomeScreenHarness, { props: { client } });
		expect(await screen.findByText('Kiểm tra độ ẩm đất')).toBeTruthy();
		await waitFor(() => expect(apiMocks.currentWeather).toHaveBeenCalledTimes(1));
		first.unmount();

		render(HomeScreenHarness, { props: { client } });
		expect(await screen.findByText('Kiểm tra độ ẩm đất')).toBeTruthy();
		expect(apiMocks.currentWeather).toHaveBeenCalledTimes(1);
		expect(apiMocks.getCareToday).toHaveBeenCalledTimes(1);
		expect(apiMocks.listNotifications).toHaveBeenCalledTimes(1);
	});
});

describe('WeatherScreen', () => {
	it('shows a skeleton while loading, then the retry card when weather is unavailable', async () => {
		let sendWeather = (_: unknown) => {};
		apiMocks.currentWeather.mockReturnValue(
			new Promise((resolve) => {
				sendWeather = resolve;
			}),
		);
		render(HomeScreenHarness, { props: { client: createClient(), screen: WeatherScreen } });
		expect(screen.getByRole('status', { name: 'Đang tải thời tiết' })).toBeTruthy();
		await waitFor(() => expect(apiMocks.currentWeather).toHaveBeenCalled());
		sendWeather({ available: false });
		expect(await screen.findByText('Không tải được thời tiết')).toBeTruthy();
		expect(screen.queryByRole('status', { name: 'Đang tải thời tiết' })).toBeNull();
	});
});
