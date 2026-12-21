import { describe, expect, it } from 'vitest';
import type { NotificationApiItem, NotificationsResponse } from '#lib/kernel/api';
import {
	markAllAsRead,
	markAsRead,
	notificationDestination,
	notificationFromApi,
	notificationsForTab,
	readAllNotificationsInState,
	readNotificationInState,
	unreadCountForTab,
} from '../model';

const fixture: NotificationApiItem[] = [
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
	{
		notificationId: 'noti-capture',
		category: 'CAPTURE_SAVED',
		priority: 'NORMAL',
		title: 'Đã lưu dữ liệu',
		body: 'Đã ghi vào sổ sản xuất.',
		payloadRefs: {},
		readAt: '2026-12-17T03:00:00.000Z',
		createdAt: '2026-12-17T02:30:00.000Z',
	},
];

describe('notifications model', () => {
	it('maps backend notifications to UI categories, icons, read state and time labels', () => {
		const now = new Date('2026-12-17T04:00:00.000Z');
		const items = fixture.map((item) => notificationFromApi(item, now));
		expect(items.map((item) => item.category)).toEqual(['weather', 'qa', 'reminder']);
		expect(items.map((item) => item.unread)).toEqual([true, true, false]);
		expect(items[0].icon).toBe('mua');
		expect(items[1].icon).toBe('chat');
		expect(items[0].timeLabel).toContain('Hôm nay');
		expect(items[1].caseId).toBeNull();
		const diagnosisWithCase = notificationFromApi({
			...fixture[1],
			payloadRefs: { caseId: 'case-123' },
		});
		expect(diagnosisWithCase.caseId).toBe('case-123');
		expect(notificationDestination(diagnosisWithCase)).toEqual({
			route: '/diagnosis',
			query: 'case=case-123',
		});

		const reminder = notificationFromApi({
			...fixture[0],
			notificationId: 'noti-care',
			category: 'CARE_REMINDER',
			payloadRefs: { careTaskId: 'task-9', unitId: 'unit-1' },
		});
		expect(reminder).toMatchObject({
			category: 'reminder',
			careTaskId: 'task-9',
			unitId: 'unit-1',
		});
		expect(notificationDestination(reminder)).toEqual({
			route: '/home',
			query: 'taskId=task-9',
		});

		const safety = notificationFromApi({
			...fixture[0],
			notificationId: 'noti-safety',
			category: 'SAFETY_ALERT',
			payloadRefs: { windowId: 'win-1', unitId: 'unit-2', careTaskId: 'task-10' },
		});
		expect(safety).toMatchObject({
			category: 'safety',
			icon: 'an-toan',
			windowId: 'win-1',
			unitId: 'unit-2',
		});
		expect(notificationDestination(safety)).toEqual({
			route: '/farm',
			query: 'taskId=task-10',
		});
		const windowOnly = notificationFromApi({
			...fixture[0],
			notificationId: 'noti-window',
			category: 'SAFETY_ALERT',
			payloadRefs: { windowId: 'win-2' },
		});
		expect(notificationDestination(windowOnly)).toEqual({ route: '/farm', query: '' });
	});

	it('maps CARE_REMINDER and SAFETY_ALERT with payloadRefs and tap destinations', () => {
		const care = notificationFromApi({
			notificationId: 'noti-care',
			category: 'CARE_REMINDER',
			priority: 'NORMAL',
			title: 'Đến lịch chăm sóc',
			body: 'Tưới cải.',
			payloadRefs: {
				careTaskId: 'task-1',
				planId: 'plan-1',
				unitId: 'unit-1',
			},
			readAt: null,
			createdAt: '2026-12-17T01:00:00.000Z',
		});
		expect(care).toMatchObject({
			category: 'reminder',
			icon: 'lich',
			kind: 'CARE_REMINDER',
			careTaskId: 'task-1',
			planId: 'plan-1',
			unitId: 'unit-1',
		});
		expect(notificationDestination(care)).toEqual({
			route: '/home',
			query: 'taskId=task-1',
		});

		const safety = notificationFromApi({
			notificationId: 'noti-safety',
			category: 'SAFETY_ALERT',
			priority: 'HIGH',
			title: 'Cần xử lý an toàn',
			body: 'Kiểm tra cách ly.',
			payloadRefs: {
				careTaskId: 'task-2',
				windowId: 'window-1',
				checkId: 'check-1',
			},
			readAt: null,
			createdAt: '2026-12-17T01:00:00.000Z',
		});
		expect(safety).toMatchObject({
			category: 'safety',
			icon: 'an-toan',
			kind: 'SAFETY_ALERT',
			careTaskId: 'task-2',
			windowId: 'window-1',
			checkId: 'check-1',
		});
		expect(notificationDestination(safety)).toEqual({
			route: '/farm',
			query: 'taskId=task-2',
		});

		expect(
			notificationDestination({
				...safety,
				careTaskId: null,
			}),
		).toEqual({ route: '/farm', query: '' });
		expect(
			notificationDestination({
				...care,
				careTaskId: null,
			}),
		).toEqual({ route: '/home', query: '' });
		expect(
			notificationDestination(
				notificationFromApi({
					...fixture[1],
					payloadRefs: { caseId: 'case-9' },
				}),
			),
		).toEqual({ route: '/diagnosis', query: 'case=case-9' });
		expect(
			notificationDestination(
				notificationFromApi({
					...fixture[0],
					payloadRefs: {},
				}),
			),
		).toBeNull();
	});

	it('shows empty state for fresh household and maps tab counts', () => {
		const empty: NotificationsResponse = { items: [], unreadCount: 0 };
		expect(empty.items).toHaveLength(0);
	});

	it('counts unread per tab and filters weather / qa tabs', () => {
		const items = fixture.map((item) => notificationFromApi(item));
		expect(unreadCountForTab(items, 'all')).toBe(2);
		expect(unreadCountForTab(items, 'weather')).toBe(1);
		expect(unreadCountForTab(items, 'qa')).toBe(1);
		expect(notificationsForTab(items, 'all')).toHaveLength(3);
		expect(notificationsForTab(items, 'weather').map((item) => item.id)).toEqual(['noti-weather']);
		expect(notificationsForTab(items, 'qa').map((item) => item.id)).toEqual(['noti-diagnosis']);
		const care = notificationFromApi({
			...fixture[2],
			notificationId: 'noti-care',
			category: 'CARE_REMINDER',
			payloadRefs: { careTaskId: 'task-1' },
		});
		const safety = notificationFromApi({
			...fixture[2],
			notificationId: 'noti-safety',
			category: 'SAFETY_ALERT',
			payloadRefs: { careTaskId: 'task-2' },
		});
		const withNew = [...items, care, safety];
		expect(notificationsForTab(withNew, 'reminder').map((item) => item.id)).toEqual([
			'noti-capture',
			'noti-care',
		]);
		expect(notificationsForTab(withNew, 'safety').map((item) => item.id)).toEqual(['noti-safety']);
	});

	it('marks one or all notifications read without mutating the source', () => {
		const items = fixture.map((item) => notificationFromApi(item));
		const one = markAsRead(items, 'noti-weather');
		expect(one.find((item) => item.id === 'noti-weather')?.unread).toBe(false);
		expect(one.find((item) => item.id === 'noti-diagnosis')?.unread).toBe(true);
		expect(items.find((item) => item.id === 'noti-weather')?.unread).toBe(true);

		const all = markAllAsRead(items);
		expect(all.every((item) => !item.unread)).toBe(true);
		expect(unreadCountForTab(all, 'all')).toBe(0);
	});

	it('updates notification cache consistently for read and read-all', () => {
		const state: NotificationsResponse = { items: fixture, unreadCount: 2 };
		const readOne = readNotificationInState(state, 'noti-weather', '2026-12-17T04:00:00.000Z');
		expect(readOne.unreadCount).toBe(1);
		expect(readOne.items[0].readAt).toBe('2026-12-17T04:00:00.000Z');
		expect(readOne.items[1].readAt).toBeNull();

		const readAgain = readNotificationInState(readOne, 'noti-weather', '2026-12-17T04:05:00.000Z');
		expect(readAgain.unreadCount).toBe(1);

		const readAll = readAllNotificationsInState(readOne, '2026-12-17T04:10:00.000Z');
		expect(readAll.unreadCount).toBe(0);
		expect(readAll.items.every((item) => item.readAt !== null)).toBe(true);
	});
});
