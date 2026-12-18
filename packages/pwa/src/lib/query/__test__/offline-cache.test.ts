import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ReadCacheModule from '#lib/offline/read-cache';

vi.mock('#lib/offline/read-cache', async (importOriginal) => {
	const actual = await importOriginal<typeof ReadCacheModule>();
	const cache = actual.createReadCache(actual.createMemoryReadCacheStore());
	return { ...actual, readCache: cache };
});

import {
	clearOfflineCacheStatus,
	fetchWithOfflineCache,
	formatOfflineCacheTime,
	type OfflineCacheResource,
	offlineCacheKey,
	offlineCacheStatus,
} from '../offline-cache.svelte';

const resource: OfflineCacheResource = 'weather';

describe('offline read cache query wrapper', () => {
	beforeEach(() => {
		clearOfflineCacheStatus();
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

	it('formats cached timestamps and skips caching without a household id', async () => {
		const label = formatOfflineCacheTime(new Date(2026, 11, 18, 7, 5).getTime());
		expect(label).toBe('07:05 18/12');
		const result = await fetchWithOfflineCache(null, resource, async () => ({ temp: 1 }));
		expect(result).toEqual({ temp: 1 });
		expect(offlineCacheStatus(null)).toBeUndefined();
	});
});
