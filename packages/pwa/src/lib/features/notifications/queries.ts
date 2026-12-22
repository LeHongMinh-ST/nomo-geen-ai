import type { QueryClient } from '@tanstack/svelte-query';
import { queryOptions } from '@tanstack/svelte-query';
import { api, type NotificationsResponse } from '#lib/kernel/api';
import {
	clearNotificationsInState,
	type NotificationTab,
	readAllNotificationsInState,
	readNotificationInState,
} from './model';

export const notificationsQueryKey = (householdId: string | null) =>
	['notifications', householdId ?? 'anonymous'] as const;

/** Shared notifications cache used by Home badge and the notifications screen. */
export function notificationsQueryOptions(householdId: string | null) {
	const key = notificationsQueryKey(householdId);
	return queryOptions({
		queryKey: key,
		queryFn: () => api.listNotifications(),
		staleTime: 60_000,
	});
}

/** Optimistically mark one notification read; rollback the cache on error. */
export function markNotificationReadMutationOptions(
	queryClient: QueryClient,
	householdId: string | null,
) {
	const key = notificationsQueryKey(householdId);
	return {
		mutationFn: (id: string) => api.markNotificationRead(id),
		onMutate: async (id: string) => {
			await queryClient.cancelQueries({ queryKey: key });
			const previous = queryClient.getQueryData<NotificationsResponse>(key);
			if (previous) {
				queryClient.setQueryData(
					key,
					readNotificationInState(previous, id, new Date().toISOString()),
				);
			}
			return { previous };
		},
		onError: (
			_error: unknown,
			_id: string,
			context: { previous?: NotificationsResponse } | undefined,
		) => {
			// Session changes clear the cache; do not resurrect a previous household's data.
			if (context?.previous && queryClient.getQueryData(key)) {
				queryClient.setQueryData(key, context.previous);
			}
		},
		onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
	};
}

/** Optimistically clear one tab of notifications; rollback the cache on error. */
export function deleteAllNotificationsMutationOptions(
	queryClient: QueryClient,
	householdId: string | null,
) {
	const key = notificationsQueryKey(householdId);
	return {
		mutationFn: (tab: NotificationTab) => api.deleteAllNotifications(tab),
		onMutate: async (tab: NotificationTab) => {
			await queryClient.cancelQueries({ queryKey: key });
			const previous = queryClient.getQueryData<NotificationsResponse>(key);
			if (previous) {
				queryClient.setQueryData(key, clearNotificationsInState(previous, tab));
			}
			return { previous };
		},
		onError: (
			_error: unknown,
			_tab: NotificationTab,
			context: { previous?: NotificationsResponse } | undefined,
		) => {
			if (context?.previous && queryClient.getQueryData(key)) {
				queryClient.setQueryData(key, context.previous);
			}
		},
		onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
	};
}

/** Optimistically mark one tab read; rollback the cache on error. */
export function markAllNotificationsReadMutationOptions(
	queryClient: QueryClient,
	householdId: string | null,
) {
	const key = notificationsQueryKey(householdId);
	return {
		mutationFn: (tab: NotificationTab) => api.markAllNotificationsRead(tab),
		onMutate: async (tab: NotificationTab) => {
			await queryClient.cancelQueries({ queryKey: key });
			const previous = queryClient.getQueryData<NotificationsResponse>(key);
			if (previous) {
				queryClient.setQueryData(
					key,
					readAllNotificationsInState(previous, new Date().toISOString(), tab),
				);
			}
			return { previous };
		},
		onError: (
			_error: unknown,
			_tab: NotificationTab,
			context: { previous?: NotificationsResponse } | undefined,
		) => {
			if (context?.previous && queryClient.getQueryData(key)) {
				queryClient.setQueryData(key, context.previous);
			}
		},
		onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
	};
}
