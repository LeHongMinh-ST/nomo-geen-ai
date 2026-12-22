import type { IconName } from '#lib/icons/paths';
import type {
	NotificationApiItem,
	NotificationsResponse,
	NotificationTabApi,
} from '#lib/kernel/api';
import { formatTimeLabel } from '#lib/utils/time';

export type NotificationCategory = 'weather' | 'qa' | 'news' | 'reminder' | 'safety';
export type NotificationTab = NotificationTabApi;

export interface NotificationEntry {
	id: string;
	category: NotificationCategory;
	icon: IconName;
	title: string;
	body: string;
	timeLabel: string;
	unread: boolean;
	/** Backend category, used for tap routing (CARE_REMINDER, SAFETY_ALERT, …). */
	kind?: string;
	/** Target diagnosis case for DIAGNOSIS_RESULT notifications. */
	caseId: string | null;
	careTaskId?: string | null;
	planId?: string | null;
	unitId?: string | null;
	checkId?: string | null;
	windowId?: string | null;
}

export interface NotificationDestination {
	route: '/home' | '/farm' | '/capture';
	query: string;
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

function refString(payloadRefs: Record<string, unknown> | undefined, key: string): string | null {
	const value = payloadRefs?.[key];
	return typeof value === 'string' && value.trim() ? value.trim() : null;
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
		CARE_REMINDER: { category: 'reminder', icon: 'lich' },
		SAFETY_ALERT: { category: 'safety', icon: 'an-toan' },
		SYSTEM: { category: 'news', icon: 'thong-bao' },
	};
	const preset = presets[category] ?? { category: 'news', icon: 'thong-bao' };
	const refs = item.payloadRefs;
	const caseId = refString(refs, 'caseId');
	return {
		id: item.notificationId,
		category: preset.category,
		icon: preset.icon,
		title: item.title,
		body: item.body,
		timeLabel: formatTimeLabel(item.createdAt, now),
		unread: !item.readAt,
		kind: category,
		caseId,
		careTaskId: refString(refs, 'careTaskId') ?? refString(refs, 'taskId'),
		planId: refString(refs, 'planId'),
		unitId: refString(refs, 'unitId'),
		checkId: refString(refs, 'checkId'),
		windowId: refString(refs, 'windowId'),
	};
}

export function notificationsFromApi(
	response: NotificationsResponse,
	now = new Date(),
): NotificationEntry[] {
	return response.items.map((item) => notificationFromApi(item, now));
}

/**
 * Resolve the in-app destination for tapping a notification.
 * Missing/invalid refs fall back safely to the module root or no navigation.
 */
export function notificationDestination(item: NotificationEntry): NotificationDestination | null {
	const kind = item.kind;
	if (kind === 'DIAGNOSIS_RESULT' || (!kind && item.category === 'qa')) {
		return item.caseId
			? { route: '/capture', query: `case=${encodeURIComponent(item.caseId)}` }
			: null;
	}
	if (kind === 'CARE_REMINDER' || (!kind && item.category === 'reminder')) {
		return item.careTaskId
			? { route: '/home', query: `taskId=${encodeURIComponent(item.careTaskId)}` }
			: { route: '/home', query: '' };
	}
	if (kind === 'SAFETY_ALERT' || (!kind && item.category === 'safety')) {
		return item.careTaskId
			? { route: '/farm', query: `taskId=${encodeURIComponent(item.careTaskId)}` }
			: { route: '/farm', query: '' };
	}
	return null;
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

function apiItemInTab(item: NotificationApiItem, tab: NotificationTab): boolean {
	return tab === 'all' || notificationFromApi(item).category === tab;
}

/** Mark unread notifications in one tab read; other tabs stay untouched. */
export function readAllNotificationsInState(
	state: NotificationsResponse,
	readAt: string,
	tab: NotificationTab = 'all',
): NotificationsResponse {
	let changed = 0;
	const items = state.items.map((item) => {
		if (item.readAt || !apiItemInTab(item, tab)) return item;
		changed += 1;
		return { ...item, readAt };
	});
	if (changed === 0) return state;
	return {
		items,
		unreadCount: Math.max(0, state.unreadCount - changed),
	};
}

/** Remove notifications in one tab; other tabs stay untouched. */
export function clearNotificationsInState(
	state: NotificationsResponse,
	tab: NotificationTab = 'all',
): NotificationsResponse {
	let removedUnread = 0;
	const items = state.items.filter((item) => {
		if (!apiItemInTab(item, tab)) return true;
		if (!item.readAt) removedUnread += 1;
		return false;
	});
	if (items.length === state.items.length) return state;
	return {
		items,
		unreadCount: Math.max(0, state.unreadCount - removedUnread),
	};
}
