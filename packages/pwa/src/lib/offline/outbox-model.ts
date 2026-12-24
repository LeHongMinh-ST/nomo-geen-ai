export interface OutboxScope {
	householdId: string;
	accountId?: string;
}

export type OutboxModality = 'voice' | 'text' | 'chip' | 'image' | 'confirm' | 'care';

export interface OutboxItem {
	id?: number;
	clientTurnId: string;
	idempotencyKey: string;
	sessionId?: string;
	clientSessionId?: string;
	householdId?: string;
	accountId?: string;
	modality: OutboxModality;
	payload: unknown;
	status: 'pending' | 'sending' | 'failed';
	attempts: number;
	lastError?: string;
	lastErrorCode?: string;
	createdAt: number;
	/** Estimated payload bytes (Blobs count their byte size) for offline storage limits. */
	sizeBytes?: number;
	/** Outbox payload discriminator used for TTL/cleanup without parsing payloads. */
	payloadKind?: string;
	/** Epoch ms after which the queued item is dropped as expired. */
	expiresAt?: number;
}

export interface CacheEntry {
	key: string;
	value: unknown;
	updatedAt: number;
	expiresAt?: number;
}

export function createOutboxItem(
	input: Pick<OutboxItem, 'clientTurnId' | 'idempotencyKey' | 'modality' | 'payload'> &
		Partial<
			Pick<
				OutboxItem,
				| 'sessionId'
				| 'clientSessionId'
				| 'householdId'
				| 'accountId'
				| 'sizeBytes'
				| 'payloadKind'
				| 'expiresAt'
				| 'createdAt'
			>
		>,
): OutboxItem {
	return {
		...input,
		status: 'pending',
		attempts: 0,
		createdAt: input.createdAt ?? Date.now(),
	};
}
