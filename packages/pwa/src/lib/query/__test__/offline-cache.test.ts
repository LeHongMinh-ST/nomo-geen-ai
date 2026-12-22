import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/kernel/api/errors';
import type * as ReadCacheModule from '#lib/offline/read-cache';

vi.mock('#lib/offline/read-cache', async (importOriginal) => {
	const actual = await importOriginal<typeof ReadCacheModule>();
	const cache = actual.createReadCache(actual.createMemoryReadCacheStore());
	return { ...actual, readCache: cache };
});

import { readCache } from '#lib/offline/read-cache';
import {
	clearOfflineCacheStatus,
	createOfflineCachedQueryFn,
	fetchWithOfflineCache,
	formatOfflineCacheTime,
	type OfflineCacheResource,
	offlineCacheKey,
	offlineCacheStatus,
} from '../offline-cache.svelte';
import { registerOfflineCacheHouseholdScope } from '../session-cache';

const resource: OfflineCacheResource = 'weather';

describe('offline read cache query wrapper', () => {
	let householdId: string | null = 'hh-a';

	beforeEach(async () => {
		householdId = 'hh-a';
		registerOfflineCacheHouseholdScope(() => householdId);
		clearOfflineCacheStatus();
		await readCache.clear();
	});

	it('scopes cache keys by household and does not cross households', async () => {
		expect(offlineCacheKey(null, resource)).toBeNull();
		const keyA = offlineCacheKey('hh-a', resource);
		const keyB = offlineCacheKey('hh-b', resource);
		expect(keyA).not.toBeNull();
		expect(keyA).not.toBe(keyB);

		const first = await fetchWithOfflineCache('hh-a', resource, async () => ({ temp: 24.5 }));
		expect(first).toEqual({ temp: 24.5 });
		expect(offlineCacheStatus(keyA)).toMatchObject({ fromCache: false });

		const fallbackA = await fetchWithOfflineCache('hh-a', resource, async () => {
			throw new TypeError('offline');
		});
		expect(fallbackA).toEqual({ temp: 24.5 });
		expect(offlineCacheStatus(keyA)?.fromCache).toBe(true);

		// A switched/logged-out scope must not read the old household's cache.
		householdId = 'hh-b';
		await expect(
			fetchWithOfflineCache('hh-a', resource, async () => {
				throw new TypeError('offline');
			}),
		).rejects.toThrow('offline');
		await expect(
			fetchWithOfflineCache('hh-b', resource, async () => {
				throw new TypeError('offline');
			}),
		).rejects.toThrow('offline');
		expect(offlineCacheStatus(keyB)).toBeUndefined();
	});

	it('refreshes cache and clears stale flag when network succeeds again', async () => {
		const key = offlineCacheKey('hh-a', resource);
		await fetchWithOfflineCache('hh-a', resource, async () => ({ temp: 20 }));
		await fetchWithOfflineCache('hh-a', resource, async () => {
			throw new TypeError('offline');
		});
		expect(offlineCacheStatus(key)?.fromCache).toBe(true);

		const fresh = await fetchWithOfflineCache('hh-a', resource, async () => ({ temp: 25 }));
		expect(fresh).toEqual({ temp: 25 });
		expect(offlineCacheStatus(key)?.fromCache).toBe(false);
		const cachedFallback = await fetchWithOfflineCache('hh-a', resource, async () => {
			throw new TypeError('offline');
		});
		expect(cachedFallback).toEqual({ temp: 25 });
	});

	it('does not fall back on auth/client errors, only network errors and 5xx', async () => {
		const key = offlineCacheKey('hh-a', resource);
		await fetchWithOfflineCache('hh-a', resource, async () => ({ temp: 24 }));
		expect(offlineCacheStatus(key)?.fromCache).toBe(false);

		for (const [code, status] of [
			['UNAUTHENTICATED', 401],
			['FORBIDDEN', 403],
			['VALIDATION_FAILED', 400],
			['NOT_FOUND', 404],
		] as const) {
			await expect(
				fetchWithOfflineCache('hh-a', resource, async () => {
					throw new ApiError(code, 'Lỗi máy chủ', status);
				}),
			).rejects.toMatchObject({ status });
			expect(offlineCacheStatus(key)?.fromCache).toBe(false);
		}

		const fallback = await fetchWithOfflineCache('hh-a', resource, async () => {
			throw new ApiError('INTERNAL_ERROR', 'Lỗi máy chủ', 500);
		});
		expect(fallback).toEqual({ temp: 24 });
		expect(offlineCacheStatus(key)?.fromCache).toBe(true);
	});

	it('does not write cache or set status when logged out during a fetch', async () => {
		const key = offlineCacheKey('hh-a', 'careToday') ?? '';
		const gate = Promise.withResolvers<{ done: number }>();
		const pending = fetchWithOfflineCache('hh-a', 'careToday', () => gate.promise);

		householdId = null;
		await readCache.clear();
		clearOfflineCacheStatus();
		gate.resolve({ done: 1 });

		expect(await pending).toEqual({ done: 1 });
		expect(await readCache.read(key)).toBeNull();
		expect(offlineCacheStatus(key)).toBeUndefined();
	});

	it('does not return cached data when logged out during a failing fetch', async () => {
		const key = offlineCacheKey('hh-a', 'careToday') ?? '';
		await fetchWithOfflineCache('hh-a', 'careToday', async () => ({ done: 1 }));
		const gate = Promise.withResolvers<{ done: number }>();
		const pending = fetchWithOfflineCache('hh-a', 'careToday', () => gate.promise);

		householdId = null;
		await readCache.clear();
		clearOfflineCacheStatus();
		gate.reject(new TypeError('offline'));

		await expect(pending).rejects.toThrow('offline');
		expect(offlineCacheStatus(key)).toBeUndefined();
	});

	it('formats cached timestamps and skips caching without a household id', async () => {
		const label = formatOfflineCacheTime(new Date(2026, 11, 18, 7, 5).getTime());
		expect(label).toBe('07:05 18/12');
		const result = await fetchWithOfflineCache(null, resource, async () => ({ temp: 1 }));
		expect(result).toEqual({ temp: 1 });
		expect(offlineCacheStatus(null)).toBeUndefined();
	});

	it('serves a fresh cached read without refetching and scopes discriminators', async () => {
		const fetcher = vi.fn(async () => ({ temp: 27 }));
		const query = createOfflineCachedQueryFn('hh-a', resource, fetcher, 'gps:10.78:106.70');
		expect(await query()).toEqual({ temp: 27 });
		expect(await query()).toEqual({ temp: 27 });
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(
			offlineCacheStatus(offlineCacheKey('hh-a', resource, 'gps:10.78:106.70'))?.fromCache,
		).toBe(true);
		expect(offlineCacheKey('hh-a', resource, 'gps:10.78:106.70')).not.toBe(
			offlineCacheKey('hh-a', resource, 'gps:21.03:105.83'),
		);
	});

	it('bypasses fresh cache when TanStack refetches existing in-memory data', async () => {
		const key = offlineCacheKey('hh-a', resource) ?? '';
		const fetcher = vi.fn(async () => ({ temp: 27 }));
		const query = createOfflineCachedQueryFn('hh-a', resource, fetcher);
		expect(await query()).toEqual({ temp: 27 });

		fetcher.mockResolvedValueOnce({ temp: 29 });
		const context = {
			client: { getQueryData: () => ({ temp: 27 }) },
			queryKey: ['weather', 'hh-a', 'current', 'default'],
		};
		expect(await query(context)).toEqual({ temp: 29 });
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(offlineCacheStatus(key)?.fromCache).toBe(false);
	});

	it('does not store or serve an unusable cached value', async () => {
		const key = offlineCacheKey('hh-a', resource) ?? '';
		const fetcher = vi.fn(async () => ({ available: false }));
		const query = createOfflineCachedQueryFn('hh-a', resource, fetcher, undefined, {
			isUsable: (value) => value.available,
		});
		expect(await query()).toEqual({ available: false });
		expect(await readCache.read(key)).toBeNull();

		fetcher.mockResolvedValueOnce({ available: true });
		expect(await query()).toEqual({ available: true });
		expect(await query()).toEqual({ available: true });
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('serves a fresh cache on mount and forces the network after mutations', async () => {
		const fetcher = vi.fn(async () => ({ name: 'Vườn A' }));
		expect(
			await fetchWithOfflineCache('hh-a', 'farmProfile', fetcher, { preferFresh: true }),
		).toEqual({ name: 'Vườn A' });
		fetcher.mockResolvedValueOnce({ name: 'Vườn B' });
		expect(
			await fetchWithOfflineCache('hh-a', 'farmProfile', fetcher, { preferFresh: true }),
		).toEqual({ name: 'Vườn A' });
		expect(fetcher).toHaveBeenCalledTimes(1);

		expect(await fetchWithOfflineCache('hh-a', 'farmProfile', fetcher)).toEqual({ name: 'Vườn B' });
		expect(fetcher).toHaveBeenCalledTimes(2);
	});
});
