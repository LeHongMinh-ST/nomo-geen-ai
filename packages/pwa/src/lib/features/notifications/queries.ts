import type { QueryClient } from '@tanstack/svelte-query';
import { queryOptions } from '@tanstack/svelte-query';
import { api, type NotificationsResponse } from '#lib/kernel/api';
import { readAllNotificationsInState, readNotificationInState } from './model';

export const notificationsQueryKey = (householdId: string | null) =>
	['notifications', householdId ?? 'anonymous'] as const;

/** Shared notifications cache used by Home badge and the notifications screen. */
export function notificationsQueryOptions(householdId: string | null) {
	const key = notificationsQueryKey(householdId);
	return queryOptions({
		queryKey: key,
		queryFn: () => api.listNotifications(),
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

/** Optimistically mark all notifications read; rollback the cache on error. */
export function markAllNotificationsReadMutationOptions(
	queryClient: QueryClient,
	householdId: string | null,
) {
	const key = notificationsQueryKey(householdId);
	return {
		mutationFn: () => api.markAllNotificationsRead(),
		onMutate: async () => {
			await queryClient.cancelQueries({ queryKey: key });
			const previous = queryClient.getQueryData<NotificationsResponse>(key);
			if (previous) {
				queryClient.setQueryData(
					key,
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
			if (context?.previous && queryClient.getQueryData(key)) {
				queryClient.setQueryData(key, context.previous);
			}
		},
		onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
	};
}
