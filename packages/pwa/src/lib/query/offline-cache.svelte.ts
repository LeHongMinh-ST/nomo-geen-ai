import { ApiError } from '#lib/kernel/api/errors';
import { readCache } from '#lib/offline/read-cache';
import { isOfflineCacheHouseholdActive } from './session-cache';

export type OfflineCacheResource = 'household' | 'weather' | 'careToday' | 'farmProfile';

export const offlineCacheResources: Record<
	OfflineCacheResource,
	{ segment: string; ttlMs: number; staleMs: number }
> = {
	household: {
		segment: 'household:me',
		ttlMs: 24 * 60 * 60 * 1000,
		staleMs: 24 * 60 * 60 * 1000,
	},
	weather: {
		segment: 'weather:current',
		ttlMs: 2 * 60 * 60 * 1000,
		staleMs: 15 * 60_000,
	},
	careToday: {
		segment: 'care:today',
		ttlMs: 6 * 60 * 60 * 1000,
		staleMs: 60_000,
	},
	farmProfile: {
		segment: 'farm-records:profile',
		ttlMs: 24 * 60 * 60 * 1000,
		staleMs: 24 * 60 * 60 * 1000,
	},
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
	discriminator?: string,
): string | null {
	if (!householdId) return null;
	const segment = offlineCacheResources[resource].segment;
	return `household:${householdId}:${discriminator ? `${segment}:${discriminator}` : segment}`;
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

interface OfflineCacheRunOptions<T> {
	/** Serve a fresh cached read without calling the network (default: network first). */
	preferFresh?: boolean;
	/** Whether a value may be stored or served from cache (e.g. skip unavailable weather). */
	isUsable?: (value: T) => boolean;
}

async function runWithOfflineCache<T>(
	householdId: string | null | undefined,
	resource: OfflineCacheResource,
	fetcher: () => Promise<T>,
	discriminator?: string,
	options: OfflineCacheRunOptions<T> = {},
): Promise<T> {
	const key = offlineCacheKey(householdId, resource, discriminator);
	if (!key || !householdId) return fetcher();
	if (!isOfflineCacheHouseholdActive(householdId)) return fetcher();
	const { ttlMs, staleMs } = offlineCacheResources[resource];
	const isUsable = (cached: { value: T } | null): cached is { value: T; updatedAt: number } =>
		cached !== null && (options.isUsable ? options.isUsable(cached.value) : true);
	if (options.preferFresh) {
		const cached = await readCache.read<T>(key);
		if (
			isUsable(cached) &&
			isOfflineCacheHouseholdActive(householdId) &&
			Date.now() - cached.updatedAt < staleMs
		) {
			statusByKey[key] = { updatedAt: cached.updatedAt, fromCache: true };
			return cached.value;
		}
	}
	try {
		const data = await fetcher();
		if (!isOfflineCacheHouseholdActive(householdId)) return data;
		const now = Date.now();
		if (options.isUsable && !options.isUsable(data)) {
			await readCache.remove(key);
			statusByKey[key] = { updatedAt: now, fromCache: false };
			return data;
		}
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
		if (!isUsable(cached) || !isOfflineCacheHouseholdActive(householdId)) throw error;
		statusByKey[key] = { updatedAt: cached.updatedAt, fromCache: true };
		return cached.value;
	}
}

interface OfflineQueryContext {
	client?: { getQueryData(queryKey: readonly unknown[]): unknown };
	queryKey?: readonly unknown[];
}

/**
 * TanStack queryFn wrapper: serve fresh cached reads across reloads, otherwise
 * fetch and cache; fall back to the scoped cache when offline. Refetches of a
 * query that already holds in-memory data bypass the fresh-cache shortcut so
 * "Thử lại" and interval refreshes actually hit the network.
 */
export function createOfflineCachedQueryFn<T>(
	householdId: string | null | undefined,
	resource: OfflineCacheResource,
	fetcher: () => Promise<T>,
	discriminator?: string,
	cacheOptions: Omit<OfflineCacheRunOptions<T>, 'preferFresh'> = {},
): (context?: OfflineQueryContext) => Promise<T> {
	return (context) => {
		const hasInMemoryData =
			context?.client !== undefined &&
			context.queryKey !== undefined &&
			context.client.getQueryData(context.queryKey) !== undefined;
		return runWithOfflineCache(householdId, resource, fetcher, discriminator, {
			...cacheOptions,
			preferFresh: !hasInMemoryData,
		});
	};
}

export interface FetchWithOfflineCacheOptions {
	/** Serve a fresh cached read without calling the network (default: network first). */
	preferFresh?: boolean;
}

/** Direct fetch wrapper with the same cache/TTL semantics (e.g. direct farm profile load). */
export function fetchWithOfflineCache<T>(
	householdId: string | null | undefined,
	resource: OfflineCacheResource,
	fetcher: () => Promise<T>,
	options: FetchWithOfflineCacheOptions = {},
): Promise<T> {
	return runWithOfflineCache(householdId, resource, fetcher, undefined, {
		preferFresh: options.preferFresh ?? false,
	});
}
