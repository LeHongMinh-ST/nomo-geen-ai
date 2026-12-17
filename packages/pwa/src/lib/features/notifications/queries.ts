import type { QueryClient } from '@tanstack/svelte-query';
import { queryOptions } from '@tanstack/svelte-query';
import { api, type NotificationsResponse } from '#lib/kernel/api';
import { readAllNotificationsInState, readNotificationInState } from './model';

export const notificationsQueryKey = ['notifications'] as const;

/** Shared notifications cache used by Home badge and the notifications screen. */
export function notificationsQueryOptions() {
	return queryOptions({
		queryKey: notificationsQueryKey,
		queryFn: () => api.listNotifications(),
	});
}

/** Optimistically mark one notification read; rollback the cache on error. */
export function markNotificationReadMutationOptions(queryClient: QueryClient) {
	return {
		mutationFn: (id: string) => api.markNotificationRead(id),
		onMutate: async (id: string) => {
			await queryClient.cancelQueries({ queryKey: notificationsQueryKey });
			const previous = queryClient.getQueryData<NotificationsResponse>(notificationsQueryKey);
			if (previous) {
				queryClient.setQueryData(
					notificationsQueryKey,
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
			if (context?.previous) {
				queryClient.setQueryData(notificationsQueryKey, context.previous);
			}
		},
		onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsQueryKey }),
	};
}

/** Optimistically mark all notifications read; rollback the cache on error. */
export function markAllNotificationsReadMutationOptions(queryClient: QueryClient) {
	return {
		mutationFn: () => api.markAllNotificationsRead(),
		onMutate: async () => {
			await queryClient.cancelQueries({ queryKey: notificationsQueryKey });
			const previous = queryClient.getQueryData<NotificationsResponse>(notificationsQueryKey);
			if (previous) {
				queryClient.setQueryData(
					notificationsQueryKey,
					readAllNotificationsInState(previous, new Date().toISOString()),
				);
			}
			return { previous };
		},
		onError: (
			_error: unknown,
			_variables: unknown,
			context: { previous?: NotificationsResponse } | undefined,
		) => {
			if (context?.previous) {
				queryClient.setQueryData(notificationsQueryKey, context.previous);
			}
		},
		onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsQueryKey }),
	};
}
