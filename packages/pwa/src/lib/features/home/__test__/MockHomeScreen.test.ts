import { render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from '$app/state';

const goto = vi.fn();
vi.mock('$app/navigation', () => ({
	goto: (...args: unknown[]) => goto(...args),
}));
vi.mock('#lib/kernel/api', () => ({
	api: {
		currentWeather: vi.fn().mockResolvedValue({ available: false }),
		listNotifications: vi.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
	},
	apiErrorMessage: () => '',
}));
vi.mock('#lib/features/auth', () => ({
	authState: { session: null },
	refreshHousehold: vi.fn().mockResolvedValue(undefined),
}));

import MockHomeScreen from '../components/MockHomeScreen.svelte';

describe('MockHomeScreen notification deep link', () => {
	beforeEach(() => {
		goto.mockReset();
		page.url = new URL('http://localhost/home');
	});

	it('forwards a taskId deep link to /farm?taskId=', async () => {
		page.url = new URL('http://localhost/home?taskId=task-water');
		render(MockHomeScreen);

		await waitFor(() => {
			expect(goto).toHaveBeenCalledWith('/farm?taskId=task-water', {
				replaceState: true,
			});
		});
	});
});
