import { ApiError, apiErrorMessage } from '#lib/kernel/api/errors';
import { createOutboxItem, type OutboxItem } from './outbox-model';

export type OutboxModality = OutboxItem['modality'];

export interface OutboxEnqueueInput {
	clientTurnId?: string;
	idempotencyKey?: string;
	sessionId?: string;
	modality: OutboxModality;
	payload: unknown;
}

export interface OutboxStore {
	add(item: OutboxItem): Promise<OutboxItem>;
	list(): Promise<OutboxItem[]>;
	update(id: number, changes: Partial<OutboxItem>): Promise<void>;
	remove(id: number): Promise<void>;
	findByKey(idempotencyKey: string): Promise<OutboxItem | undefined>;
	findByClientTurnId(clientTurnId: string): Promise<OutboxItem | undefined>;
}

export type OutboxItemPatch = Partial<Pick<OutboxItem, 'payload' | 'sessionId'>>;

export interface OutboxHandlerContext {
	update(patch: OutboxItemPatch): Promise<OutboxItem>;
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
}

export interface OutboxService {
	readonly items: OutboxItem[];
	list(sessionId?: string): OutboxItem[];
	enqueue(input: OutboxEnqueueInput): Promise<OutboxItem>;
	drain(): Promise<void>;
	retry(id: number): Promise<void>;
	discard(id: number): Promise<void>;
	discardByKey(idempotencyKey: string): Promise<void>;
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

	let items = $state<OutboxItem[]>([]);
	let loaded = false;
	let loadPromise: Promise<void> | null = null;
	let mutationQueue: Promise<void> = Promise.resolve();
	let drainPromise: Promise<void> | null = null;
	const listeners = new Set<OutboxListener>();

	function setItems(next: OutboxItem[]): void {
		items = sortItems(next);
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
			})();
		}
		await loadPromise;
	}

	function list(sessionId?: string): OutboxItem[] {
		const sorted = sortItems(items);
		if (!sessionId) return sorted;
		return sorted.filter((item) => item.sessionId === sessionId);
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
		const index = items.findIndex((item) => item.id === id);
		if (index >= 0) {
			const next = items.slice();
			const current = next[index];
			if (current) next[index] = { ...current, ...changes };
			setItems(next);
		}
	}

	function removeLocal(id: number): void {
		setItems(items.filter((item) => item.id !== id));
	}

	async function enqueue(input: OutboxEnqueueInput): Promise<OutboxItem> {
		await load();
		return serialize(async () => {
			const clientTurnId = input.clientTurnId ?? input.idempotencyKey ?? createOutboxKey('client');
			const idempotencyKey =
				input.idempotencyKey ??
				(input.clientTurnId ? `key-${input.clientTurnId}` : createOutboxKey('idem'));
			const existingByKey = await store.findByKey(idempotencyKey);
			if (existingByKey) return existingByKey;
			const existingByTurn = await store.findByClientTurnId(clientTurnId);
			if (existingByTurn) return existingByTurn;
			const saved = await store.add(
				createOutboxItem({
					clientTurnId,
					idempotencyKey,
					sessionId: input.sessionId,
					modality: input.modality,
					payload: input.payload,
				}),
			);
			setItems([...items, saved]);
			notifyChanged();
			return saved;
		});
	}

	async function processItem(item: OutboxItem): Promise<'continue' | 'stop'> {
		const id = item.id;
		if (id === undefined) return 'stop';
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
			});
			await store.remove(id);
			removeLocal(id);
			emit({ type: 'processed', item: { ...current, status: 'sending' }, result });
			notifyChanged();
			return 'continue';
		} catch (error) {
			const lastError = apiErrorMessage(error);
			if (isNetworkError(error)) {
				current = { ...current, status: 'pending', attempts, lastError };
				await applyUpdate(id, { status: 'pending', attempts, lastError });
				emit({ type: 'failed', item: current, error });
				notifyChanged();
				return 'stop';
			}
			if (isRetryableServerError(error)) {
				current = { ...current, status: 'pending', attempts, lastError };
				await applyUpdate(id, { status: 'pending', attempts, lastError });
				emit({ type: 'failed', item: current, error });
				notifyChanged();
				return 'stop';
			}
			current = { ...current, status: 'failed', attempts, lastError };
			await applyUpdate(id, { status: 'failed', attempts, lastError });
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
			const stuck = items.filter((item) => item.status === 'sending');
			for (const item of stuck) {
				if (item.id !== undefined) {
					await applyUpdate(item.id, { status: 'pending' });
				}
			}
			while (isOnline()) {
				const next = list().find((item) => item.status === 'pending');
				if (!next) break;
				const outcome = await processItem(next);
				if (outcome === 'stop') break;
			}
			notifyChanged();
		})().finally(() => {
			drainPromise = null;
		});
		return drainPromise;
	}

	async function retry(id: number): Promise<void> {
		await load();
		const item = items.find((entry) => entry.id === id);
		if (!item) return;
		await applyUpdate(id, { status: 'pending', lastError: undefined });
		notifyChanged();
		if (isOnline()) await drain();
	}

	async function discard(id: number): Promise<void> {
		await load();
		await store.remove(id);
		removeLocal(id);
		notifyChanged();
	}

	async function discardByKey(idempotencyKey: string): Promise<void> {
		await load();
		const local = items.find((item) => item.idempotencyKey === idempotencyKey);
		const target = local ?? (await store.findByKey(idempotencyKey));
		if (!target || target.id === undefined) return;
		await discard(target.id);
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
		if (autoDrain && isOnline()) void drain();
	});

	return {
		get items() {
			return items;
		},
		list,
		enqueue,
		drain,
		retry,
		discard,
		discardByKey,
		subscribe,
		ready: load,
		dispose() {
			if (target) target.removeEventListener('online', handleOnline);
			listeners.clear();
		},
	};
}
