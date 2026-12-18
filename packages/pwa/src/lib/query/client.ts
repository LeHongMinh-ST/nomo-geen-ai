import { QueryClient } from '@tanstack/svelte-query';
import { clearOfflineCacheStatus } from './offline-cache.svelte';
import { registerQueryCacheClearer } from './session-cache';

/**
 * Server-state cache cho các API capture/commit.
 * Offline queue & cache bền vững nằm ở Dexie (src/lib/offline/db.ts);
 * TanStack Query chỉ giữ cache trong bộ nhớ + retry khi online.
 */
export function createQueryClient(): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 30_000,
				retry: 1,
				refetchOnWindowFocus: false,
				refetchOnReconnect: 'always',
			},
			mutations: {
				retry: 0,
			},
		},
	});
}

export const queryClient = createQueryClient();
registerQueryCacheClearer(() => {
	queryClient.clear();
	clearOfflineCacheStatus();
});
