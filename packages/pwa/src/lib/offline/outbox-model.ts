export interface OutboxItem {
	id?: number;
	clientTurnId: string;
	idempotencyKey: string;
	sessionId?: string;
	modality: 'voice' | 'text' | 'chip' | 'image' | 'confirm';
	payload: unknown;
	status: 'pending' | 'sending' | 'failed';
	attempts: number;
	lastError?: string;
	createdAt: number;
}

export interface CacheEntry {
	key: string;
	value: unknown;
	updatedAt: number;
	expiresAt?: number;
}

export function createOutboxItem(
	input: Pick<OutboxItem, 'clientTurnId' | 'idempotencyKey' | 'modality' | 'payload'> &
		Partial<Pick<OutboxItem, 'sessionId'>>,
): OutboxItem {
	return {
		...input,
		status: 'pending',
		attempts: 0,
		createdAt: Date.now(),
	};
}
