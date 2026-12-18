import { outboxPayloadKind } from './outbox-payloads';

/**
 * Offline outbox retention/size policy.
 * Mirrors backend media limits (MEDIA_MAX_IMAGE_BYTES=5MB, MEDIA_MAX_AUDIO_BYTES=10MB)
 * so an oversized item is rejected locally instead of failing after the upload starts.
 */
export const OFFLINE_OUTBOX_POLICY = {
	/** Blob payloads (photos, voice audio) stay queued at most 7 days. */
	blobTtlMs: 7 * 24 * 60 * 60 * 1000,
	/** Small text/JSON payloads (capture turns, confirmations, care actions) stay 30 days. */
	textTtlMs: 30 * 24 * 60 * 60 * 1000,
	maxImageBytes: 5 * 1024 * 1024,
	maxAudioBytes: 10 * 1024 * 1024,
	maxTotalBytes: 50 * 1024 * 1024,
} as const;

export const OFFLINE_OUTBOX_COPY = {
	imageTooLarge:
		'Ảnh vượt quá 5 MB nên chưa lưu vào hàng đợi. Chụp ảnh nhỏ hơn để đồng bộ khi có mạng.',
	audioTooLarge:
		'Bản ghi âm vượt quá 10 MB nên chưa lưu vào hàng đợi. Ghi âm ngắn hơn để đồng bộ khi có mạng.',
	storageFull:
		'Hàng đợi offline đã đầy. Hãy kết nối mạng để đồng bộ hoặc xoá bớt mục cũ rồi thử lại.',
} as const;

const BLOB_PAYLOAD_KINDS: Record<string, true> = {
	voice_audio: true,
	diagnosis_photo: true,
};

function byteLength(value: string): number {
	if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length;
	return value.length * 2;
}

function payloadSize(payload: unknown, seen: Set<unknown>): number {
	if (payload === null || payload === undefined) return 0;
	if (typeof Blob !== 'undefined' && payload instanceof Blob) return payload.size;
	if (payload instanceof ArrayBuffer) return payload.byteLength;
	if (ArrayBuffer.isView(payload)) return payload.byteLength;
	if (typeof payload === 'string') return byteLength(payload);
	if (typeof payload === 'number' || typeof payload === 'boolean' || typeof payload === 'bigint') {
		return 8;
	}
	if (typeof payload === 'object') {
		if (seen.has(payload)) return 0;
		seen.add(payload);
		let total = 0;
		for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
			total += byteLength(key) + payloadSize(value, seen);
		}
		return total;
	}
	return 0;
}

/** Best-effort byte size of an outbox payload; Blobs report their real size. */
export function estimateOutboxPayloadSize(payload: unknown): number {
	return payloadSize(payload, new Set());
}

export function outboxPayloadTtlMs(kind: string | undefined): number {
	return kind && BLOB_PAYLOAD_KINDS[kind]
		? OFFLINE_OUTBOX_POLICY.blobTtlMs
		: OFFLINE_OUTBOX_POLICY.textTtlMs;
}

/** Validate per-item limits before writing to storage; throws friendly copy on overflow. */
export function assertOutboxPayloadAllowed(payload: unknown, sizeBytes: number): void {
	const kind = outboxPayloadKind(payload);
	if (kind === 'diagnosis_photo' && sizeBytes > OFFLINE_OUTBOX_POLICY.maxImageBytes) {
		throw new Error(OFFLINE_OUTBOX_COPY.imageTooLarge);
	}
	if (kind === 'voice_audio' && sizeBytes > OFFLINE_OUTBOX_POLICY.maxAudioBytes) {
		throw new Error(OFFLINE_OUTBOX_COPY.audioTooLarge);
	}
}

export function isOutboxItemExpired(
	item: { createdAt: number; expiresAt?: number; payloadKind?: string; payload?: unknown },
	now = Date.now(),
): boolean {
	const expiresAt =
		item.expiresAt ??
		(item.createdAt ?? 0) + outboxPayloadTtlMs(item.payloadKind ?? outboxPayloadKind(item.payload));
	return Number.isFinite(expiresAt) && expiresAt <= now;
}

export function outboxItemSize(item: { sizeBytes?: number; payload?: unknown }): number {
	return item.sizeBytes ?? estimateOutboxPayloadSize(item.payload);
}
