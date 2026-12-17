import type { IconName } from '#lib/icons/paths';
import type { NotificationApiItem, NotificationsResponse } from '#lib/kernel/api';
import { formatTimeLabel } from '#lib/utils/time';

export type NotificationCategory = 'weather' | 'qa' | 'news' | 'reminder';
export type NotificationTab = 'all' | 'weather' | 'qa';

export interface NotificationEntry {
	id: string;
	category: NotificationCategory;
	icon: IconName;
	title: string;
	body: string;
	timeLabel: string;
	unread: boolean;
	/** Target diagnosis case for DIAGNOSIS_RESULT notifications. */
	caseId: string | null;
}

export function notificationsForTab(
	items: readonly NotificationEntry[],
	tab: NotificationTab,
): NotificationEntry[] {
	return tab === 'all' ? [...items] : items.filter((item) => item.category === tab);
}

export function unreadCountForTab(
	items: readonly NotificationEntry[],
	tab: NotificationTab,
): number {
	return items.filter((item) => item.unread && (tab === 'all' || item.category === tab)).length;
}

export function markAsRead(items: readonly NotificationEntry[], id: string): NotificationEntry[] {
	return items.map((item) => (item.id === id && item.unread ? { ...item, unread: false } : item));
}

export function markAllAsRead(items: readonly NotificationEntry[]): NotificationEntry[] {
	return items.map((item) => (item.unread ? { ...item, unread: false } : item));
}

/** Map a backend notification (GET /notifications) to its UI view model. */
export function notificationFromApi(
	item: NotificationApiItem,
	now = new Date(),
): NotificationEntry {
	const category = item.category.toUpperCase();
	const presets: Record<string, { category: NotificationCategory; icon: IconName }> = {
		WEATHER_ALERT: { category: 'weather', icon: 'mua' },
		DIAGNOSIS_RESULT: { category: 'qa', icon: 'chat' },
		CAPTURE_SAVED: { category: 'reminder', icon: 'nhat-ky' },
		SYSTEM: { category: 'news', icon: 'thong-bao' },
	};
	const preset = presets[category] ?? { category: 'news', icon: 'thong-bao' };
	const caseId =
		category === 'DIAGNOSIS_RESULT' && typeof item.payloadRefs?.caseId === 'string'
			? item.payloadRefs.caseId
			: null;
	return {
		id: item.notificationId,
		category: preset.category,
		icon: preset.icon,
		title: item.title,
		body: item.body,
		timeLabel: formatTimeLabel(item.createdAt, now),
		unread: !item.readAt,
		caseId,
	};
}

export function notificationsFromApi(
	response: NotificationsResponse,
	now = new Date(),
): NotificationEntry[] {
	return response.items.map((item) => notificationFromApi(item, now));
}

export function readNotificationInState(
	state: NotificationsResponse,
	id: string,
	readAt: string,
): NotificationsResponse {
	let changed = false;
	const items = state.items.map((item) => {
		if (item.notificationId !== id || item.readAt) return item;
		changed = true;
		return { ...item, readAt };
	});
	if (!changed) return state;
	return {
		items,
		unreadCount: Math.max(0, state.unreadCount - 1),
	};
}

export function readAllNotificationsInState(
	state: NotificationsResponse,
	readAt: string,
): NotificationsResponse {
	if (state.unreadCount === 0 && state.items.every((item) => item.readAt)) return state;
	return {
		items: state.items.map((item) => (item.readAt ? item : { ...item, readAt })),
		unreadCount: 0,
	};
}
