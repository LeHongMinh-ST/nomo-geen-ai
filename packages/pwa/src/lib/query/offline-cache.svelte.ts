import { ApiError } from '#lib/kernel/api/errors';
import { readCache } from '#lib/offline/read-cache';
import { isOfflineCacheHouseholdActive } from './session-cache';

export type OfflineCacheResource = 'household' | 'weather' | 'careToday' | 'farmProfile';

export const offlineCacheResources: Record<
	OfflineCacheResource,
	{ segment: string; ttlMs: number }
> = {
	household: { segment: 'household:me', ttlMs: 24 * 60 * 60 * 1000 },
	weather: { segment: 'weather:current', ttlMs: 2 * 60 * 60 * 1000 },
	careToday: { segment: 'care:today', ttlMs: 6 * 60 * 60 * 1000 },
	farmProfile: { segment: 'farm-records:profile', ttlMs: 24 * 60 * 60 * 1000 },
};

export interface OfflineCacheStatus {
	updatedAt: number;
	fromCache: boolean;
}

const statusByKey = $state<Record<string, OfflineCacheStatus>>({});

/** Cache key scoped by household so cached reads never cross households/accounts. */
export function offlineCacheKey(
	householdId: string | null | undefined,
	resource: OfflineCacheResource,
): string | null {
	if (!householdId) return null;
	return `household:${householdId}:${offlineCacheResources[resource].segment}`;
}

export function offlineCacheStatus(key: string | null): OfflineCacheStatus | undefined {
	return key ? statusByKey[key] : undefined;
}

export function clearOfflineCacheStatus(): void {
	for (const key of Object.keys(statusByKey)) delete statusByKey[key];
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

/** `HH:MM dd/mm` label for cached read data. */
export function formatOfflineCacheTime(updatedAt: number): string {
	const date = new Date(updatedAt);
	return `${pad(date.getHours())}:${pad(date.getMinutes())} ${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

function isCacheFallbackError(error: unknown): boolean {
	if (error instanceof ApiError) {
		return (
			error.code === 'NETWORK_ERROR' ||
			error.status === 0 ||
			(error.status >= 500 && error.status < 600)
		);
	}
	return error instanceof TypeError;
}

async function runWithOfflineCache<T>(
	householdId: string | null | undefined,
	resource: OfflineCacheResource,
	fetcher: () => Promise<T>,
): Promise<T> {
	const key = offlineCacheKey(householdId, resource);
	if (!key || !householdId) return fetcher();
	if (!isOfflineCacheHouseholdActive(householdId)) return fetcher();
	const { ttlMs } = offlineCacheResources[resource];
	try {
		const data = await fetcher();
		if (!isOfflineCacheHouseholdActive(householdId)) return data;
		const now = Date.now();
		await readCache.write(key, data, ttlMs, now);
		if (!isOfflineCacheHouseholdActive(householdId)) {
			// Logout/switch raced the cache write; do not leave the old household's data behind.
			await readCache.remove(key);
			return data;
		}
		statusByKey[key] = { updatedAt: now, fromCache: false };
		return data;
	} catch (error) {
		if (!isCacheFallbackError(error) || !isOfflineCacheHouseholdActive(householdId)) {
			throw error;
		}
		const cached = await readCache.read<T>(key);
		if (!cached || !isOfflineCacheHouseholdActive(householdId)) throw error;
		statusByKey[key] = { updatedAt: cached.updatedAt, fromCache: true };
		return cached.value;
	}
}

/** TanStack queryFn wrapper: cache successful reads, fall back to scoped cache when offline. */
export function createOfflineCachedQueryFn<T>(
	householdId: string | null | undefined,
	resource: OfflineCacheResource,
	fetcher: () => Promise<T>,
): () => Promise<T> {
	return () => runWithOfflineCache(householdId, resource, fetcher);
}

/** Direct fetch wrapper with the same cache/TTL semantics (e.g. direct farm profile load). */
export function fetchWithOfflineCache<T>(
	householdId: string | null | undefined,
	resource: OfflineCacheResource,
	fetcher: () => Promise<T>,
): Promise<T> {
	return runWithOfflineCache(householdId, resource, fetcher);
}
