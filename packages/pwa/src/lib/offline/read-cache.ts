import type { CacheEntry } from './outbox-model';

export interface ReadCacheValue<T = unknown> {
	value: T;
	updatedAt: number;
}

export interface ReadCacheStore {
	get(key: string): Promise<CacheEntry | undefined>;
	put(entry: CacheEntry): Promise<void>;
	delete(key: string): Promise<void>;
	clear(): Promise<void>;
	prune(now: number): Promise<void>;
}

export interface ReadCacheService {
	read<T>(key: string, now?: number): Promise<ReadCacheValue<T> | null>;
	write<T>(key: string, value: T, ttlMs: number, now?: number): Promise<void>;
	remove(key: string): Promise<void>;
	clear(): Promise<void>;
	prune(now?: number): Promise<void>;
}

export function createMemoryReadCacheStore(): ReadCacheStore {
	const rows = new Map<string, CacheEntry>();
	const clone = (entry: CacheEntry): CacheEntry => ({ ...entry, value: entry.value });
	return {
		async get(key) {
			const entry = rows.get(key);
			return entry ? clone(entry) : undefined;
		},
		async put(entry) {
			rows.set(entry.key, clone(entry));
		},
		async delete(key) {
			rows.delete(key);
		},
		async clear() {
			rows.clear();
		},
		async prune(now) {
			for (const [key, entry] of [...rows.entries()]) {
				if (entry.expiresAt !== undefined && entry.expiresAt <= now) rows.delete(key);
			}
		},
	};
}

export function createNoopReadCacheStore(): ReadCacheStore {
	return {
		async get() {
			return undefined;
		},
		async put() {},
		async delete() {},
		async clear() {},
		async prune() {},
	};
}

export function createDexieReadCacheStore(): ReadCacheStore {
	// Keep Dexie out of the initial route bundle; only load it when IndexedDB is used.
	async function table() {
		const { getDb } = await import('./db');
		return getDb().cache;
	}
	return {
		async get(key) {
			const db = await table();
			return db.get(key);
		},
		async put(entry) {
			const db = await table();
			await db.put(entry);
		},
		async delete(key) {
			const db = await table();
			await db.delete(key);
		},
		async clear() {
			const db = await table();
			await db.clear();
		},
		async prune(now) {
			const db = await table();
			await db.where('expiresAt').belowOrEqual(now).delete();
		},
	};
}

function defaultReadCacheStore(): ReadCacheStore {
	if (typeof indexedDB === 'undefined') return createNoopReadCacheStore();
	return createDexieReadCacheStore();
}

/** Cache for read queries, scoped by household key and TTL; all storage errors are best-effort. */
export function createReadCache(store: ReadCacheStore = defaultReadCacheStore()): ReadCacheService {
	return {
		async read<T>(key: string, now = Date.now()): Promise<ReadCacheValue<T> | null> {
			try {
				const entry = await store.get(key);
				if (!entry) return null;
				if (entry.expiresAt !== undefined && entry.expiresAt <= now) {
					await store.delete(key);
					return null;
				}
				return { value: entry.value as T, updatedAt: entry.updatedAt };
			} catch {
				return null;
			}
		},
		async write<T>(key: string, value: T, ttlMs: number, now = Date.now()): Promise<void> {
			try {
				await store.put({ key, value, updatedAt: now, expiresAt: now + ttlMs });
			} catch {
				// Cache writes must never break a successful network response.
			}
		},
		async remove(key: string): Promise<void> {
			try {
				await store.delete(key);
			} catch {
				// Best-effort cleanup.
			}
		},
		async clear(): Promise<void> {
			try {
				await store.clear();
			} catch {
				// Session boundaries must not fail because of IndexedDB.
			}
		},
		async prune(now = Date.now()): Promise<void> {
			try {
				await store.prune(now);
			} catch {
				// Best-effort cleanup.
			}
		},
	};
}

/** Shared app read cache (Dexie in browsers, no-op in jsdom/SSR). */
export const readCache = createReadCache();
