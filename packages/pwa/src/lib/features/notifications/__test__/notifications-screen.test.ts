import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authState } from '#lib/features/auth';
import type * as KernelApi from '#lib/kernel/api';
import type { NotificationApiItem, NotificationsResponse } from '#lib/kernel/api';
import { notificationsQueryKey } from '../queries';
import NotificationsScreenHarness from './NotificationsScreenHarness.svelte';

const householdId = 'hh-test';
const notificationsKey = notificationsQueryKey(householdId);

const apiMock = vi.hoisted(() => ({
	listNotifications: vi.fn(),
	markNotificationRead: vi.fn(),
	markAllNotificationsRead: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

function initialItems(): NotificationApiItem[] {
	return [
		{
			notificationId: 'noti-weather',
			category: 'WEATHER_ALERT',
			priority: 'HIGH',
			title: 'Cảnh báo mưa lớn',
			body: 'Kiểm tra rãnh thoát nước.',
			payloadRefs: {},
			readAt: null,
			createdAt: '2026-12-17T01:00:00.000Z',
		},
		{
			notificationId: 'noti-diagnosis',
			category: 'DIAGNOSIS_RESULT',
			priority: 'HIGH',
			title: 'Có kết quả chẩn đoán',
			body: 'Mở ứng dụng để xem chi tiết.',
			payloadRefs: {},
			readAt: null,
			createdAt: '2026-12-17T02:00:00.000Z',
		},
	];
}

function createTestClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false, gcTime: 0 },
			mutations: { retry: false },
		},
	});
}

function seedServerState(): NotificationsResponse {
	return { items: initialItems(), unreadCount: 2 };
}

describe('NotificationsScreen server data', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		authState.session = {
			account: {
				accountId: 'acc-test',
				loginIdentifier: 'test@nomogreen.local',
				role: 'FARMER',
				status: 'ACTIVE',
			},
			household: {
				householdId,
				displayName: 'Hộ Test',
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

	it('renders loading state', () => {
		const pending = new Promise<never>(() => {});
		apiMock.listNotifications.mockReturnValue(pending);
		const { getByText } = render(NotificationsScreenHarness, {
			props: { client: createTestClient() },
		});
		expect(getByText('Đang tải thông báo…')).toBeTruthy();
	});

	it('renders error state with retry', async () => {
		apiMock.listNotifications.mockRejectedValue(new Error('Mất kết nối máy chủ'));
		const { findByText, findByRole } = render(NotificationsScreenHarness, {
			props: { client: createTestClient() },
		});
		expect(await findByText('Không tải được thông báo')).toBeTruthy();
		expect(await findByRole('button', { name: 'Thử lại' })).toBeTruthy();
	});

	it('renders empty state for a fresh household and disables actions', async () => {
		apiMock.listNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
		const { findByText, getByRole } = render(NotificationsScreenHarness, {
			props: { client: createTestClient() },
		});
		expect(await findByText('Chưa có thông báo')).toBeTruthy();
		expect(
			(getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }) as HTMLButtonElement).disabled,
		).toBe(true);
	});

	it('calls PATCH on single read and updates cached unread count', async () => {
		let serverState = seedServerState();
		apiMock.listNotifications.mockImplementation(async () => structuredClone(serverState));
		apiMock.markNotificationRead.mockImplementation(async (id: string) => {
			const item = serverState.items.find((entry) => entry.notificationId === id);
			if (item) item.readAt = '2026-12-17T04:00:00.000Z';
			serverState = {
				...serverState,
				unreadCount: Math.max(0, serverState.unreadCount - 1),
			};
			return { id };
		});
		const client = createTestClient();
		const { findByText, getByRole } = render(NotificationsScreenHarness, {
			props: { client },
		});

		await findByText('Cảnh báo mưa lớn');
		expect(getByRole('tab', { name: /Thời tiết/ }).textContent).toContain('1');
		await fireEvent.click(getByRole('button', { name: /Cảnh báo mưa lớn/ }));
		await waitFor(() => expect(apiMock.markNotificationRead).toHaveBeenCalledWith('noti-weather'));
		await waitFor(() =>
			expect(client.getQueryData<NotificationsResponse>(notificationsKey)?.unreadCount).toBe(1),
		);
		await waitFor(() =>
			expect(getByRole('tab', { name: /Thời tiết/ }).textContent).not.toContain('chưa đọc'),
		);
	});

	it('marks a second notification read while an earlier read mutation is still pending', async () => {
		const serverState = seedServerState();
		apiMock.listNotifications.mockImplementation(async () => structuredClone(serverState));
		const pending = Promise.withResolvers<{ id: string }>();
		apiMock.markNotificationRead
			.mockReturnValueOnce(pending.promise)
			.mockResolvedValueOnce({ id: 'noti-diagnosis' });
		const client = createTestClient();
		const { findByText, getByRole } = render(NotificationsScreenHarness, {
			props: { client },
		});

		await findByText('Cảnh báo mưa lớn');
		expect(getByRole('tab', { name: /Thời tiết/ }).textContent).toContain('chưa đọc');
		await fireEvent.click(getByRole('button', { name: /Cảnh báo mưa lớn/ }));
		await waitFor(() => expect(apiMock.markNotificationRead).toHaveBeenCalledWith('noti-weather'));
		await waitFor(() =>
			expect(
				client
					.getQueryData<NotificationsResponse>(notificationsKey)
					?.items.find((item) => item.notificationId === 'noti-weather')?.readAt,
			).not.toBeNull(),
		);
		await waitFor(() =>
			expect(getByRole('tab', { name: /Thời tiết/ }).textContent).not.toContain('chưa đọc'),
		);
		await fireEvent.click(getByRole('button', { name: /Có kết quả chẩn đoán/ }));
		await waitFor(() =>
			expect(apiMock.markNotificationRead).toHaveBeenCalledWith('noti-diagnosis'),
		);
		expect(apiMock.markNotificationRead).toHaveBeenCalledTimes(2);
		pending.resolve({ id: 'noti-weather' });
	});

	it('calls POST read-all and clears cached unread count', async () => {
		let serverState = seedServerState();
		apiMock.listNotifications.mockImplementation(async () => structuredClone(serverState));
		apiMock.markAllNotificationsRead.mockImplementation(async () => {
			serverState = {
				items: serverState.items.map((item) => ({
					...item,
					readAt: item.readAt ?? '2026-12-17T04:00:00.000Z',
				})),
				unreadCount: 0,
			};
			return { updated: 2 };
		});
		const client = createTestClient();
		const { findByText, getByRole } = render(NotificationsScreenHarness, {
			props: { client },
		});

		await findByText('Cảnh báo mưa lớn');
		await fireEvent.click(getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }));
		await waitFor(() => expect(apiMock.markAllNotificationsRead).toHaveBeenCalledOnce());
		await waitFor(() =>
			expect(client.getQueryData<NotificationsResponse>(notificationsKey)?.unreadCount).toBe(0),
		);
		await waitFor(() =>
			expect(
				(getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }) as HTMLButtonElement).disabled,
			).toBe(true),
		);
		expect(await findByText('Cảnh báo mưa lớn')).toBeTruthy();
		expect(await findByText('Có kết quả chẩn đoán')).toBeTruthy();
	});

	it('rolls back optimistic read-all and shows error when backend fails', async () => {
		const serverState = seedServerState();
		apiMock.listNotifications.mockImplementation(async () => structuredClone(serverState));
		const pending = Promise.withResolvers<{ updated: number }>();
		apiMock.markAllNotificationsRead.mockReturnValue(pending.promise);
		const client = createTestClient();
		const { findByText, getByRole } = render(NotificationsScreenHarness, {
			props: { client },
		});

		await findByText('Cảnh báo mưa lớn');
		await fireEvent.click(getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }));
		await waitFor(() =>
			expect(client.getQueryData<NotificationsResponse>(notificationsKey)?.unreadCount).toBe(0),
		);
		pending.reject(new Error('Lỗi máy chủ'));
		await waitFor(() =>
			expect(client.getQueryData<NotificationsResponse>(notificationsKey)?.unreadCount).toBe(2),
		);
		expect(await findByText('Chưa cập nhật được thông báo')).toBeTruthy();
		await waitFor(() =>
			expect(
				(getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }) as HTMLButtonElement).disabled,
			).toBe(false),
		);
	});

	it('rolls back optimistic single read when PATCH fails', async () => {
		const serverState = seedServerState();
		apiMock.listNotifications.mockImplementation(async () => structuredClone(serverState));
		const pending = Promise.withResolvers<NotificationApiItem>();
		apiMock.markNotificationRead.mockReturnValue(pending.promise);
		const client = createTestClient();
		const { findByText, getByRole } = render(NotificationsScreenHarness, {
			props: { client },
		});

		await findByText('Cảnh báo mưa lớn');
		await fireEvent.click(getByRole('button', { name: /Cảnh báo mưa lớn/ }));
		await waitFor(() =>
			expect(client.getQueryData<NotificationsResponse>(notificationsKey)?.unreadCount).toBe(1),
		);
		pending.reject(new Error('Không đánh dấu được'));
		await waitFor(() =>
			expect(client.getQueryData<NotificationsResponse>(notificationsKey)?.unreadCount).toBe(2),
		);
		expect(await findByText('Chưa cập nhật được thông báo')).toBeTruthy();
	});
});
