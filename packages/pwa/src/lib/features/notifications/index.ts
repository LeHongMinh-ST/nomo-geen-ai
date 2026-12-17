/**
 * Public gateway for the notifications feature.
 */
export { default as NotificationsScreen } from './components/notifications-screen.svelte';
export { notificationRoutes, notificationsCopy, notificationTabs } from './constants';
export {
	markAllAsRead,
	markAsRead,
	type NotificationCategory,
	type NotificationItem,
	type NotificationTab,
	notificationFromApi,
	notificationsForTab,
	notificationsFromApi,
	readAllNotificationsInState,
	readNotificationInState,
	unreadCountForTab,
} from './model';
export {
	markAllNotificationsReadMutationOptions,
	markNotificationReadMutationOptions,
	notificationsQueryKey,
	notificationsQueryOptions,
} from './queries';
