import { ApiError, apiErrorMessage } from '#lib/kernel/api/errors';
import { createOutboxItem, type OutboxItem, type OutboxScope } from './outbox-model';
import { outboxPayloadKind } from './outbox-payloads';
import {
	assertOutboxPayloadAllowed,
	estimateOutboxPayloadSize,
	isOutboxItemExpired,
	OFFLINE_OUTBOX_COPY,
	OFFLINE_OUTBOX_POLICY,
	outboxItemSize,
	outboxPayloadTtlMs,
} from './outbox-policy';

export type OutboxModality = OutboxItem['modality'];

export interface OutboxEnqueueInput {
	clientTurnId?: string;
	idempotencyKey?: string;
	sessionId?: string;
	clientSessionId?: string;
	modality: OutboxModality;
	payload: unknown;
}

export interface OutboxStore {
	add(item: OutboxItem): Promise<OutboxItem>;
	list(): Promise<OutboxItem[]>;
	update(id: number, changes: Partial<OutboxItem>): Promise<void>;
	remove(id: number): Promise<void>;
	clear(): Promise<void>;
	findByKey(idempotencyKey: string): Promise<OutboxItem | undefined>;
	findByClientTurnId(clientTurnId: string): Promise<OutboxItem | undefined>;
}

export type OutboxItemPatch = Partial<Pick<OutboxItem, 'payload' | 'sessionId'>>;

export interface OutboxHandlerContext {
	update(patch: OutboxItemPatch): Promise<OutboxItem>;
	/** Assign a server capture session to this item and the whole queued offline turn group. */
	assignSession(sessionId: string): Promise<OutboxItem>;
}

export type OutboxHandler = (item: OutboxItem, ctx: OutboxHandlerContext) => Promise<unknown>;

export type OutboxEvent =
	| { type: 'processed'; item: OutboxItem; result: unknown }
	| { type: 'failed'; item: OutboxItem; error: unknown }
	| { type: 'changed'; items: OutboxItem[] };

export type OutboxListener = (event: OutboxEvent) => void;

export interface OutboxOptions {
	store?: OutboxStore;
	handlers?: Partial<Record<OutboxModality, OutboxHandler>>;
	isOnline?: () => boolean;
	autoDrain?: boolean;
	onlineTarget?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
	/** Current household/account scope. Omit for an unscoped (test) outbox. */
	getScope?: () => OutboxScope | null;
	/** Optional session refresh before sending queued work (e.g. after offline restore). */
	beforeDrain?: () => Promise<void> | void;
	retryDelayMs?: number;
	maxRetryDelayMs?: number;
}

export interface OutboxService {
	readonly items: OutboxItem[];
	list(sessionId?: string): OutboxItem[];
	enqueue(input: OutboxEnqueueInput): Promise<OutboxItem>;
	drain(): Promise<void>;
	retry(id: number): Promise<void>;
	retryAll(): Promise<void>;
	discard(id: number): Promise<void>;
	discardByKey(idempotencyKey: string): Promise<void>;
	clear(): Promise<void>;
	subscribe(listener: OutboxListener): () => void;
	ready(): Promise<void>;
	dispose(): void;
}

export function isNavigatorOnline(): boolean {
	return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function isNetworkError(error: unknown): boolean {
	if (error instanceof ApiError) {
		return error.code === 'NETWORK_ERROR' || error.status === 0;
	}
	return error instanceof TypeError;
}

export function isClientError(error: unknown): boolean {
	return error instanceof ApiError && error.status >= 400 && error.status < 500;
}

function isRetryableServerError(error: unknown): boolean {
	return error instanceof ApiError && error.status >= 500;
}

function createOutboxKey(prefix: string): string {
	const random =
		typeof globalThis.crypto?.randomUUID === 'function'
			? globalThis.crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
	return `${prefix}-${random}`;
}

function sortItems(items: OutboxItem[]): OutboxItem[] {
	return [...items].sort(
		(left, right) => left.createdAt - right.createdAt || (left.id ?? 0) - (right.id ?? 0),
	);
}

export function createMemoryOutboxStore(initial: OutboxItem[] = []): OutboxStore {
	let nextId = Math.max(0, ...initial.map((item) => item.id ?? 0)) + 1;
	let rows = initial.map((item) => ({ ...item }));
	const clone = (item: OutboxItem): OutboxItem => ({ ...item });
	return {
		async add(item) {
			const saved = { ...item, id: item.id ?? nextId++ };
			rows.push(saved);
			return clone(saved);
		},
		async list() {
			return sortItems(rows).map(clone);
		},
		async update(id, changes) {
			rows = rows.map((row) => (row.id === id ? { ...row, ...changes } : row));
		},
		async remove(id) {
			rows = rows.filter((row) => row.id !== id);
		},
		async clear() {
			rows = [];
		},
		async findByKey(idempotencyKey) {
			const found = rows.find((row) => row.idempotencyKey === idempotencyKey);
			return found ? clone(found) : undefined;
		},
		async findByClientTurnId(clientTurnId) {
			const found = rows.find((row) => row.clientTurnId === clientTurnId);
			return found ? clone(found) : undefined;
		},
	};
}

export function createDexieOutboxStore(): OutboxStore {
	// Keep Dexie out of the initial route bundles: only load it when the
	// browser actually uses IndexedDB storage.
	async function table() {
		const { getDb } = await import('./db');
		return getDb().outbox;
	}
	return {
		async add(item) {
			const db = await table();
			const id = await db.add(item);
			return { ...item, id: Number(id) };
		},
		async list() {
			const db = await table();
			return sortItems(await db.orderBy('createdAt').toArray());
		},
		async update(id, changes) {
			const db = await table();
			await db.update(id, changes);
		},
		async remove(id) {
			const db = await table();
			await db.delete(id);
		},
		async clear() {
			const db = await table();
			await db.clear();
		},
		async findByKey(idempotencyKey) {
			const db = await table();
			return db.where('idempotencyKey').equals(idempotencyKey).first();
		},
		async findByClientTurnId(clientTurnId) {
			const db = await table();
			return db.where('clientTurnId').equals(clientTurnId).first();
		},
	};
}

export function createOutbox(options: OutboxOptions = {}): OutboxService {
	const store = options.store ?? createDexieOutboxStore();
	const handlers = options.handlers ?? {};
	const isOnline = options.isOnline ?? isNavigatorOnline;
	const autoDrain = options.autoDrain ?? true;
	const getScope = options.getScope;
	const retryDelayMs = options.retryDelayMs ?? 1000;
	const maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;

	let allItems = $state<OutboxItem[]>([]);
	let loaded = false;
	let loadPromise: Promise<void> | null = null;
	let mutationQueue: Promise<void> = Promise.resolve();
	let drainPromise: Promise<void> | null = null;
	let retryTimer: ReturnType<typeof setTimeout> | null = null;
	let disposed = false;
	const listeners = new Set<OutboxListener>();

	function matchesCurrentScope(item: OutboxItem): boolean {
		if (!getScope) return true;
		const scope = getScope();
		if (!scope) return false;
		if (!item.householdId || item.householdId !== scope.householdId) return false;
		if (scope.accountId && item.accountId !== scope.accountId) return false;
		return true;
	}

	function visibleItems(sessionId?: string): OutboxItem[] {
		const scoped = sortItems(allItems).filter(matchesCurrentScope);
		return sessionId ? scoped.filter((item) => item.sessionId === sessionId) : scoped;
	}

	function setItems(next: OutboxItem[]): void {
		allItems = sortItems(next);
	}

	function emit(event: OutboxEvent): void {
		for (const listener of listeners) {
			try {
				listener(event);
			} catch {
				// A broken listener must not stop the queue.
			}
		}
	}

	function notifyChanged(): void {
		emit({ type: 'changed', items: list() });
	}

	async function pruneExpired(now = Date.now()): Promise<number> {
		const expired = allItems.filter(
			(item) =>
				item.id !== undefined && item.status !== 'sending' && isOutboxItemExpired(item, now),
		);
		if (expired.length === 0) return 0;
		const removedIds = new Set<number>();
		for (const item of expired) {
			if (item.id === undefined) continue;
			try {
				await store.remove(item.id);
				removedIds.add(item.id);
			} catch {
				// Keep the row if IndexedDB rejects deletion; a later prune can retry.
			}
		}
		if (removedIds.size === 0) return 0;
		setItems(allItems.filter((item) => item.id === undefined || !removedIds.has(item.id)));
		notifyChanged();
		return removedIds.size;
	}

	async function load(): Promise<void> {
		if (loaded) return;
		if (!loadPromise) {
			loadPromise = (async () => {
				try {
					setItems(await store.list());
				} catch {
					setItems([]);
				} finally {
					loaded = true;
				}
				await pruneExpired();
			})();
		}
		await loadPromise;
	}

	function list(sessionId?: string): OutboxItem[] {
		return visibleItems(sessionId);
	}

	function serialize<T>(task: () => Promise<T>): Promise<T> {
		const result = mutationQueue.then(task, task);
		mutationQueue = result.then(
			() => undefined,
			() => undefined,
		);
		return result;
	}

	async function applyUpdate(id: number, changes: Partial<OutboxItem>): Promise<void> {
		await store.update(id, changes);
		const index = allItems.findIndex((item) => item.id === id);
		if (index >= 0) {
			const next = allItems.slice();
			const current = next[index];
			if (current) next[index] = { ...current, ...changes };
			setItems(next);
		}
	}

	function removeLocal(id: number): void {
		setItems(allItems.filter((item) => item.id !== id));
	}

	function scheduleRetry(delay: number): void {
		if (disposed || !autoDrain) return;
		if (retryTimer !== null) clearTimeout(retryTimer);
		retryTimer = setTimeout(() => {
			retryTimer = null;
			if (!disposed && isOnline()) void drain();
		}, delay);
	}

	function backoffDelay(attempts: number): number {
		return Math.min(maxRetryDelayMs, retryDelayMs * 2 ** Math.min(attempts, 5));
	}

	async function enqueue(input: OutboxEnqueueInput): Promise<OutboxItem> {
		await load();
		return serialize(async () => {
			const scope = getScope ? getScope() : undefined;
			if (getScope && !scope) {
				throw new Error('Phiên đăng nhập chưa sẵn sàng để lưu hàng đợi offline.');
			}
			await pruneExpired();
			let clientTurnId = input.clientTurnId ?? input.idempotencyKey ?? createOutboxKey('client');
			let idempotencyKey =
				input.idempotencyKey ??
				(input.clientTurnId ? `key-${input.clientTurnId}` : createOutboxKey('idem'));

			const existingByKey = await store.findByKey(idempotencyKey);
			if (existingByKey && matchesCurrentScope(existingByKey)) return existingByKey;
			const existingByTurn = await store.findByClientTurnId(clientTurnId);
			if (existingByTurn && matchesCurrentScope(existingByTurn)) return existingByTurn;
			// Keys are random per household; avoid colliding with another household's stored row.
			if (existingByKey) idempotencyKey = createOutboxKey('idem');
			if (existingByTurn) clientTurnId = createOutboxKey('client');

			const now = Date.now();
			const sizeBytes = estimateOutboxPayloadSize(input.payload);
			assertOutboxPayloadAllowed(input.payload, sizeBytes);
			const storedBytes = allItems.reduce((total, item) => total + outboxItemSize(item), 0);
			if (storedBytes + sizeBytes > OFFLINE_OUTBOX_POLICY.maxTotalBytes) {
				throw new Error(OFFLINE_OUTBOX_COPY.storageFull);
			}
			const payloadKind = outboxPayloadKind(input.payload);

			const saved = await store.add(
				createOutboxItem({
					clientTurnId,
					idempotencyKey,
					sessionId: input.sessionId,
					clientSessionId: input.clientSessionId,
					householdId: scope?.householdId,
					accountId: scope?.accountId,
					modality: input.modality,
					payload: input.payload,
					sizeBytes,
					payloadKind,
					expiresAt: now + outboxPayloadTtlMs(payloadKind),
					createdAt: now,
				}),
			);
			setItems([...allItems, saved]);
			notifyChanged();
			if (isOnline() && matchesCurrentScope(saved)) scheduleRetry(retryDelayMs);
			return saved;
		});
	}

	async function processItem(item: OutboxItem): Promise<'continue' | 'stop'> {
		const id = item.id;
		if (id === undefined) return 'stop';
		if (!matchesCurrentScope(item)) return 'stop';
		const attempts = item.attempts + 1;
		let current: OutboxItem = { ...item, status: 'sending', attempts };
		await applyUpdate(id, { status: 'sending', attempts });
		const handler = handlers[current.modality];
		if (!handler) {
			const lastError = `Thiếu trình xử lý cho mục ${current.modality}.`;
			current = { ...current, status: 'failed', lastError };
			await applyUpdate(id, { status: 'failed', lastError });
			emit({ type: 'failed', item: current, error: new Error(lastError) });
			notifyChanged();
			return 'continue';
		}
		try {
			const result = await handler(current, {
				update: async (patch) => {
					current = { ...current, ...patch };
					await applyUpdate(id, patch);
					return current;
				},
				assignSession: async (sessionId) => {
					const group = current.clientSessionId;
					const targets = allItems.filter(
						(row) =>
							row.id !== undefined &&
							row.status !== 'failed' &&
							matchesCurrentScope(row) &&
							(row.id === id || (Boolean(group) && row.clientSessionId === group)),
					);
					for (const target of targets) {
						const targetId = target.id;
						if (targetId === undefined) continue;
						if (target.sessionId !== sessionId) {
							await applyUpdate(targetId, { sessionId });
						}
					}
					current = { ...current, sessionId };
					notifyChanged();
					return current;
				},
			});
			const stillPresent = allItems.some((row) => row.id === id);
			await store.remove(id);
			removeLocal(id);
			if (!stillPresent || !matchesCurrentScope(current)) {
				notifyChanged();
				return 'stop';
			}
			emit({ type: 'processed', item: { ...current, status: 'sending' }, result });
			notifyChanged();
			return 'continue';
		} catch (error) {
			const lastError = apiErrorMessage(error);
			const lastErrorCode = error instanceof ApiError ? error.code : undefined;
			if (!matchesCurrentScope(current)) {
				notifyChanged();
				return 'stop';
			}
			if (isNetworkError(error)) {
				current = { ...current, status: 'pending', attempts, lastError, lastErrorCode };
				await applyUpdate(id, { status: 'pending', attempts, lastError, lastErrorCode });
				emit({ type: 'failed', item: current, error });
				notifyChanged();
				return 'stop';
			}
			if (isRetryableServerError(error)) {
				current = { ...current, status: 'pending', attempts, lastError, lastErrorCode };
				await applyUpdate(id, { status: 'pending', attempts, lastError, lastErrorCode });
				emit({ type: 'failed', item: current, error });
				notifyChanged();
				return 'stop';
			}
			current = { ...current, status: 'failed', attempts, lastError, lastErrorCode };
			await applyUpdate(id, { status: 'failed', attempts, lastError, lastErrorCode });
			emit({ type: 'failed', item: current, error });
			notifyChanged();
			return 'continue';
		}
	}

	async function drain(): Promise<void> {
		if (!isOnline()) return;
		if (drainPromise) return drainPromise;
		drainPromise = (async () => {
			await load();
			await pruneExpired();
			if (getScope && !getScope()) return;
			const stuck = visibleItems().filter((item) => item.status === 'sending');
			for (const item of stuck) {
				if (item.id !== undefined) {
					await applyUpdate(item.id, { status: 'pending' });
				}
			}
			if (!visibleItems().some((item) => item.status === 'pending')) return;
			if (options.beforeDrain) {
				try {
					await options.beforeDrain();
				} catch {
					// Queue can still try; a real auth failure will fail through the normal handlers.
				}
			}
			if (getScope && !getScope()) {
				notifyChanged();
				return;
			}
			while (isOnline()) {
				if (getScope && !getScope()) break;
				const next = visibleItems().find((item) => item.status === 'pending');
				if (!next) break;
				const outcome = await processItem(next);
				if (outcome === 'stop') break;
			}
			notifyChanged();
			const pending = visibleItems().find((item) => item.status === 'pending');
			if (autoDrain && isOnline() && pending) {
				scheduleRetry(backoffDelay(pending.attempts));
			}
		})().finally(() => {
			drainPromise = null;
		});
		return drainPromise;
	}

	async function retry(id: number): Promise<void> {
		await load();
		const item = allItems.find((entry) => entry.id === id && matchesCurrentScope(entry));
		if (!item) return;
		await applyUpdate(id, {
			status: 'pending',
			lastError: undefined,
			lastErrorCode: undefined,
		});
		notifyChanged();
		if (isOnline()) await drain();
	}

	async function retryAll(): Promise<void> {
		await load();
		await serialize(async () => {
			const failed = allItems.filter(
				(item) => item.id !== undefined && item.status === 'failed' && matchesCurrentScope(item),
			);
			for (const item of failed) {
				if (item.id === undefined) continue;
				await applyUpdate(item.id, {
					status: 'pending',
					lastError: undefined,
					lastErrorCode: undefined,
				});
			}
		});
		notifyChanged();
		if (isOnline()) await drain();
	}

	async function discard(id: number): Promise<void> {
		await load();
		const item = allItems.find((entry) => entry.id === id && matchesCurrentScope(entry));
		if (!item) return;
		await store.remove(id);
		removeLocal(id);
		notifyChanged();
	}

	async function discardByKey(idempotencyKey: string): Promise<void> {
		await load();
		const local = allItems.find(
			(item) => item.idempotencyKey === idempotencyKey && matchesCurrentScope(item),
		);
		const stored = local ?? (await store.findByKey(idempotencyKey));
		if (!stored || !matchesCurrentScope(stored) || stored.id === undefined) return;
		await discard(stored.id);
	}

	async function clear(): Promise<void> {
		await load();
		await serialize(async () => {
			await store.clear();
			setItems([]);
			notifyChanged();
		});
	}

	function subscribe(listener: OutboxListener): () => void {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}

	const target: Pick<Window, 'addEventListener' | 'removeEventListener'> | null =
		options.onlineTarget !== undefined
			? options.onlineTarget
			: typeof window !== 'undefined'
				? window
				: null;

	function handleOnline(): void {
		void drain();
	}

	if (autoDrain && target) {
		target.addEventListener('online', handleOnline);
	}

	void load().then(() => {
		// Give mounted screens a microtask/timer turn to adopt persisted items before draining.
		if (!disposed && autoDrain && isOnline()) scheduleRetry(0);
	});

	return {
		get items() {
			return list();
		},
		list,
		enqueue,
		drain,
		retry,
		retryAll,
		discard,
		discardByKey,
		clear,
		subscribe,
		ready: load,
		dispose() {
			disposed = true;
			if (retryTimer !== null) clearTimeout(retryTimer);
			if (target) target.removeEventListener('online', handleOnline);
			listeners.clear();
		},
	};
}
