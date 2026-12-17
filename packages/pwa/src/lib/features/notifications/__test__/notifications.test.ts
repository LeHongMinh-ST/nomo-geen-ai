import { describe, expect, it } from 'vitest';
import { initialNotifications } from '../constants';
import { markAllAsRead, markAsRead, notificationsForTab, unreadCountForTab } from '../model';

describe('notifications model', () => {
	it('đếm số chưa đọc theo tab', () => {
		const items = initialNotifications.map((item) => ({ ...item }));
		expect(unreadCountForTab(items, 'all')).toBe(2);
		expect(unreadCountForTab(items, 'weather')).toBe(1);
		expect(unreadCountForTab(items, 'qa')).toBe(1);
	});

	it('lọc thông báo theo tab Thời tiết và Hỏi đáp', () => {
		const items = initialNotifications.map((item) => ({ ...item }));
		expect(notificationsForTab(items, 'all')).toHaveLength(4);
		expect(notificationsForTab(items, 'weather').map((item) => item.id)).toEqual(['weather-rain']);
		expect(notificationsForTab(items, 'qa').map((item) => item.id)).toEqual(['qa-le-nam']);
	});

	it('đánh dấu một thông báo đã đọc không đổi dữ liệu gốc', () => {
		const items = initialNotifications.map((item) => ({ ...item }));
		const updated = markAsRead(items, 'weather-rain');
		expect(updated.find((item) => item.id === 'weather-rain')?.unread).toBe(false);
		expect(updated.find((item) => item.id === 'qa-le-nam')?.unread).toBe(true);
		expect(items.find((item) => item.id === 'weather-rain')?.unread).toBe(true);
	});

	it('đánh dấu tất cả đã đọc', () => {
		const items = initialNotifications.map((item) => ({ ...item }));
		const updated = markAllAsRead(items);
		expect(updated.every((item) => !item.unread)).toBe(true);
		expect(unreadCountForTab(updated, 'all')).toBe(0);
	});
});
