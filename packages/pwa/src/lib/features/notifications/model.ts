import type { IconName } from '#lib/icons/paths';

export type NotificationCategory = 'weather' | 'qa' | 'news' | 'reminder';
export type NotificationTab = 'all' | 'weather' | 'qa';

export interface NotificationItem {
	id: string;
	category: NotificationCategory;
	icon: IconName;
	title: string;
	body: string;
	timeLabel: string;
	unread: boolean;
}

export function notificationsForTab(
	items: readonly NotificationItem[],
	tab: NotificationTab,
): NotificationItem[] {
	return tab === 'all' ? [...items] : items.filter((item) => item.category === tab);
}

export function unreadCountForTab(
	items: readonly NotificationItem[],
	tab: NotificationTab,
): number {
	return items.filter((item) => item.unread && (tab === 'all' || item.category === tab)).length;
}

export function markAsRead(items: readonly NotificationItem[], id: string): NotificationItem[] {
	return items.map((item) => (item.id === id && item.unread ? { ...item, unread: false } : item));
}

export function markAllAsRead(items: readonly NotificationItem[]): NotificationItem[] {
	return items.map((item) => (item.unread ? { ...item, unread: false } : item));
}
