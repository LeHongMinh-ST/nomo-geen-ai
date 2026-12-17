import Dexie, { type EntityTable } from 'dexie';
import type { CacheEntry, OutboxItem } from './outbox-model';

/**
 * Lưu trữ cục bộ cho offline queue + cache ngắn hạn (Dexie/IndexedDB).
 * - Outbox chỉ cho input chưa gửi: voice note/chip/text/ảnh + client_turn_id/idempotency_key.
 * - Không auto-commit voice offline; chờ mạng + xác nhận ở server.
 * - Không lưu refresh token/secret trong IndexedDB (theo kế hoạch bảo mật §3.8).
 */
export type { CacheEntry, OutboxItem } from './outbox-model';
export { createOutboxItem } from './outbox-model';

class NomoGreenDb extends Dexie {
	outbox!: EntityTable<OutboxItem, 'id'>;
	cache!: EntityTable<CacheEntry, 'key'>;

	constructor() {
		super('nomogreen-pwa');
		this.version(1).stores({
			outbox: '++id, clientTurnId, idempotencyKey, sessionId, status, createdAt',
			cache: 'key, updatedAt, expiresAt',
		});
	}
}

let dbInstance: NomoGreenDb | undefined;

export function getDb(): NomoGreenDb {
	dbInstance ??= new NomoGreenDb();
	return dbInstance;
}
