/**
 * Tiny bridge so the auth feature can clear/resume the app outbox on session boundaries
 * without importing the Dexie/offline feature graph (and without a module cycle).
 */
export interface OutboxSessionHooks {
	clear?: () => Promise<void>;
	resume?: () => void | Promise<void>;
}

let hooks: OutboxSessionHooks = {};

export function registerOutboxSessionHooks(next: OutboxSessionHooks): void {
	hooks = next;
}

export async function clearOutboxForSession(): Promise<void> {
	try {
		await hooks.clear?.();
	} catch {
		// Local logout must succeed even if IndexedDB cleanup fails.
	}
	if (typeof indexedDB === 'undefined') return;
	try {
		// Dynamic import keeps Dexie out of the auth/initial route bundle when no offline screen ran.
		const { getDb } = await import('./db');
		const db = getDb();
		// Session boundary clears both queued writes and household-scoped read cache.
		await Promise.all([db.outbox.clear(), db.cache.clear()]);
	} catch {
		// Local logout must succeed even if IndexedDB cleanup fails.
	}
}

export function resumeOutboxForSession(): void {
	try {
		void hooks.resume?.();
	} catch {
		// Resuming a queue is best-effort; callers continue with the session.
	}
}
