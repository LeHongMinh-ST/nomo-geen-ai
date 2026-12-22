/**
 * Public gateway for the notifications feature.
 */

export { default as MorningDigestCard } from './components/MorningDigestCard.svelte';
export { default as NotificationCenter } from './components/NotificationCenter.svelte';
export { default as NotificationFilterTabs } from './components/NotificationFilterTabs.svelte';
export { default as NotificationItem } from './components/NotificationItem.svelte';
export { default as NotificationPermissionPrompt } from './components/NotificationPermissionPrompt.svelte';
export { default as NotificationsScreen } from './components/notifications-screen.svelte';
export { default as QuietHoursSetting } from './components/QuietHoursSetting.svelte';
export {
	notificationComponentsCopy,
	notificationRoutes,
	notificationsCopy,
	notificationTabs,
	quietHoursHourOptions,
} from './constants';
export {
	clearNotificationsInState,
	markAllAsRead,
	markAsRead,
	type NotificationCategory,
	type NotificationEntry,
	type NotificationTab,
	notificationFromApi,
	notificationsForTab,
	notificationsFromApi,
	readAllNotificationsInState,
	readNotificationInState,
	unreadCountForTab,
} from './model';
export {
	deleteAllNotificationsMutationOptions,
	markAllNotificationsReadMutationOptions,
	markNotificationReadMutationOptions,
	notificationsQueryKey,
	notificationsQueryOptions,
} from './queries';
export type {
	MorningDigestItem,
	NotificationPermissionState,
	NotificationTabOption,
} from './types';
