import { QueryClient } from '@tanstack/svelte-query';
import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
	authState: { session: null },
	refreshHousehold: vi.fn().mockResolvedValue(undefined),
}));

import HomeScreenHarness from './HomeScreenHarness.svelte';

function createClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: 5 * 60_000 },
		},
	});
}

describe('HomeScreen notification deep link', () => {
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
