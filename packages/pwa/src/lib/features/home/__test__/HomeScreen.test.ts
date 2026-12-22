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
vi.mock('#lib/kernel/api', () => ({
	api: {
		currentWeather: vi.fn().mockResolvedValue({ available: false }),
		listNotifications: vi.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
		getCareToday: vi.fn().mockImplementation(async () => careToday),
	},
	apiErrorMessage: () => '',
}));
vi.mock('#lib/features/auth', () => ({
	authState: { session: null },
	refreshHousehold: vi.fn().mockResolvedValue(undefined),
}));

import HomeScreen from '../components/HomeScreen.svelte';

describe('HomeScreen notification deep link', () => {
	beforeEach(() => {
		goto.mockReset();
		page.url = new URL('http://localhost/home');
	});

	it('forwards a taskId deep link to /farm?taskId=', async () => {
		page.url = new URL('http://localhost/home?taskId=task-water');
		render(HomeScreen);

		await waitFor(() => {
			expect(goto).toHaveBeenCalledWith('/farm?taskId=task-water', {
				replaceState: true,
			});
		});
	});

	it('shows overdue and tomorrow work even when today is free', async () => {
		render(HomeScreen);
		expect(await screen.findByText('Kiểm tra độ ẩm đất')).toBeTruthy();
		expect(screen.getByText('Quá hạn')).toBeTruthy();
		expect(screen.getByText('Ngày mai')).toBeTruthy();
		expect(screen.getByText('Gieo hạt')).toBeTruthy();
		expect(screen.queryByText('Hôm nay')).toBeNull();
	});
});
