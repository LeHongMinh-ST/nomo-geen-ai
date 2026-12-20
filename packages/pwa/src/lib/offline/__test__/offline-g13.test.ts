import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/kernel/api/client';
import { ApiError } from '#lib/kernel/api/errors';
import { createAppOutbox } from '../app-outbox';
import { createMemoryOutboxStore, createOutbox } from '../outbox.svelte';
import type { OutboxItem } from '../outbox-model';
import type { CareTaskPayload } from '../outbox-payloads';
import { OFFLINE_OUTBOX_POLICY } from '../outbox-policy';
import { createMemoryReadCacheStore, createReadCache } from '../read-cache';

const completionPayload: CareTaskPayload = {
	kind: 'care_task',
	action: 'complete',
	taskId: 'task-1',
	taskTitle: 'Tưới nước',
};

describe('offline outbox policy (G-13)', () => {
	it('stores size/payload-kind/expiry metadata and prunes expired items on load', async () => {
		vi.useFakeTimers();
		const now = 1_760_000_000_000;
		vi.setSystemTime(now);
		try {
			const expired: OutboxItem = {
				id: 1,
				clientTurnId: 'photo-old',
				idempotencyKey: 'key-photo-old',
				modality: 'image',
				payload: {
					kind: 'diagnosis_photo',
					file: new Blob(['old']),
					filename: 'old.png',
					purpose: 'DIAGNOSIS_PHOTO',
				},
				status: 'pending',
				attempts: 0,
				createdAt: now - OFFLINE_OUTBOX_POLICY.blobTtlMs - 1000,
				sizeBytes: 3,
				payloadKind: 'diagnosis_photo',
			};
			const fresh: OutboxItem = {
				id: 2,
				clientTurnId: 'turn-fresh',
				idempotencyKey: 'key-turn-fresh',
				modality: 'text',
				payload: { kind: 'capture_turn', input: { text: 'còn hạn' }, context: {} },
				status: 'pending',
				attempts: 0,
				createdAt: now - 1000,
				sizeBytes: 80,
				payloadKind: 'capture_turn',
			};
			const store = createMemoryOutboxStore([expired, fresh]);
			const outbox = createOutbox({ store, autoDrain: false });
			await outbox.ready();
			expect(outbox.list().map((item) => item.clientTurnId)).toEqual(['turn-fresh']);

			const saved = await outbox.enqueue({
				clientTurnId: 'care-1',
				idempotencyKey: 'care-key-1',
				modality: 'care',
				payload: completionPayload,
			});
			expect(saved.sizeBytes).toBeGreaterThan(0);
			expect(saved.payloadKind).toBe('care_task');
			expect(saved.expiresAt).toBeGreaterThan(now);
			outbox.dispose();
		} finally {
			vi.useRealTimers();
		}
	});

	it('rejects an oversized photo with friendly copy without dropping other items', async () => {
		const store = createMemoryOutboxStore();
		const outbox = createOutbox({ store, autoDrain: false });
		await outbox.enqueue({
			clientTurnId: 'care-1',
			idempotencyKey: 'care-key-1',
			modality: 'care',
			payload: completionPayload,
		});
		const oversized = new Blob([new Uint8Array(OFFLINE_OUTBOX_POLICY.maxImageBytes + 1)]);

		await expect(
			outbox.enqueue({
				clientTurnId: 'photo-1',
				idempotencyKey: 'photo-key-1',
				modality: 'image',
				payload: {
					kind: 'diagnosis_photo',
					file: oversized,
					filename: 'leaf.png',
					purpose: 'DIAGNOSIS_PHOTO',
				},
			}),
		).rejects.toThrow('Ảnh vượt quá 5 MB');

		expect(outbox.list()).toHaveLength(1);
		expect(outbox.list()[0]?.clientTurnId).toBe('care-1');
		outbox.dispose();
	});

	it('prunes an expired item with the same idempotency key before dedupe', async () => {
		vi.useFakeTimers();
		try {
			const start = 1_760_000_000_000;
			vi.setSystemTime(start);
			const store = createMemoryOutboxStore();
			const outbox = createOutbox({ store, autoDrain: false });
			await outbox.ready();
			const original = await outbox.enqueue({
				clientTurnId: 'care-old',
				idempotencyKey: 'care-same-key',
				modality: 'care',
				payload: completionPayload,
			});
			expect(outbox.list()).toHaveLength(1);

			vi.setSystemTime(start + OFFLINE_OUTBOX_POLICY.textTtlMs + 1000);
			const renewed = await outbox.enqueue({
				clientTurnId: 'care-new',
				idempotencyKey: 'care-same-key',
				modality: 'care',
				payload: completionPayload,
			});
			expect(renewed.id).not.toBe(original.id);
			expect(renewed.clientTurnId).toBe('care-new');
			expect(outbox.list()).toHaveLength(1);
			outbox.dispose();
		} finally {
			vi.useRealTimers();
		}
	});

	it('rejects queueing when total stored bytes exceed the limit', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_760_000_000_000);
		try {
			const store = createMemoryOutboxStore([
				{
					id: 1,
					clientTurnId: 'existing',
					idempotencyKey: 'existing-key',
					modality: 'care',
					payload: completionPayload,
					status: 'pending',
					attempts: 0,
					createdAt: 1_760_000_000_000,
					sizeBytes: OFFLINE_OUTBOX_POLICY.maxTotalBytes,
					payloadKind: 'care_task',
				},
			]);
			const outbox = createOutbox({ store, autoDrain: false });
			await expect(
				outbox.enqueue({
					clientTurnId: 'care-2',
					idempotencyKey: 'care-key-2',
					modality: 'care',
					payload: { ...completionPayload, taskId: 'task-2' },
				}),
			).rejects.toThrow('Hàng đợi offline đã đầy');
			expect(outbox.list()).toHaveLength(1);
			expect(outbox.list()[0]?.clientTurnId).toBe('existing');
			outbox.dispose();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('care task offline queue handlers', () => {
	function careClient(overrides: Partial<Record<string, unknown>> = {}): ApiClient {
		return {
			completeCareTask: vi
				.fn()
				.mockResolvedValue({ task: { id: 'task-1' }, event: null, replayed: false }),
			skipCareTask: vi.fn().mockResolvedValue({ id: 'task-1', status: 'SKIPPED' }),
			rescheduleCareTask: vi.fn().mockResolvedValue({ id: 'task-1', status: 'PENDING' }),
			...overrides,
		} as unknown as ApiClient;
	}

	it('replays complete, skip and reschedule queued items in FIFO order with their keys', async () => {
		const client = careClient();
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'care-complete-task-1-v1',
			idempotencyKey: 'care-complete-task-1-v1',
			modality: 'care',
			payload: completionPayload,
		});
		await outbox.enqueue({
			clientTurnId: 'care-skip-task-1-v1',
			idempotencyKey: 'care-skip-task-1-v1',
			modality: 'care',
			payload: {
				kind: 'care_task',
				action: 'skip',
				taskId: 'task-1',
				taskTitle: 'Tưới nước',
				reason: 'Trời mưa',
			} satisfies CareTaskPayload,
		});
		await outbox.enqueue({
			clientTurnId: 'care-reschedule-task-1-v1-2026-12-20-none',
			idempotencyKey: 'care-reschedule-task-1-v1-2026-12-20-none',
			modality: 'care',
			payload: {
				kind: 'care_task',
				action: 'reschedule',
				taskId: 'task-1',
				taskTitle: 'Tưới nước',
				dueDate: '2026-12-20',
				dueTime: null,
				expectedVersion: 1,
			} satisfies CareTaskPayload,
		});

		await outbox.drain();

		expect(client.completeCareTask).toHaveBeenCalledWith('task-1', {
			idempotencyKey: 'care-complete-task-1-v1',
		});
		expect(client.skipCareTask).toHaveBeenCalledWith('task-1', {
			reason: 'Trời mưa',
			idempotencyKey: 'care-skip-task-1-v1',
		});
		expect(client.rescheduleCareTask).toHaveBeenCalledWith('task-1', {
			dueDate: '2026-12-20',
			dueTime: null,
			expectedVersion: 1,
			idempotencyKey: 'care-reschedule-task-1-v1-2026-12-20-none',
		});
		expect(outbox.list()).toHaveLength(0);
		outbox.dispose();
	});

	it('keeps a care item pending on network errors and reuses the key on retry', async () => {
		const completeCareTask = vi
			.fn()
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce({ task: { id: 'task-1' }, event: null, replayed: false });
		const client = careClient({ completeCareTask });
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'care-complete-task-1-v1',
			idempotencyKey: 'care-complete-task-1-v1',
			modality: 'care',
			payload: completionPayload,
		});

		await outbox.drain();
		expect(outbox.list()[0]).toMatchObject({ status: 'pending', attempts: 1 });

		await outbox.drain();
		expect(completeCareTask).toHaveBeenCalledTimes(2);
		expect(completeCareTask.mock.calls[1]).toEqual([
			'task-1',
			{ idempotencyKey: 'care-complete-task-1-v1' },
		]);
		expect(outbox.list()).toHaveLength(0);
		outbox.dispose();
	});

	it('marks care items failed on 4xx without automatic retry', async () => {
		const completeCareTask = vi
			.fn()
			.mockRejectedValue(new ApiError('CARE_TASK_ALREADY_COMPLETED', 'Việc đã hoàn thành.', 409));
		const client = careClient({ completeCareTask });
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'care-complete-task-1-v1',
			idempotencyKey: 'care-complete-task-1-v1',
			modality: 'care',
			payload: completionPayload,
		});

		await outbox.drain();
		await outbox.drain();

		expect(completeCareTask).toHaveBeenCalledTimes(1);
		expect(outbox.list()[0]).toMatchObject({ status: 'failed', attempts: 1 });
		expect(outbox.list()[0]?.lastError).toContain('Việc đã hoàn thành');
		outbox.dispose();
	});

	it('retryAll requeues failed items and syncs them with pending items', async () => {
		const completeCareTask = vi
			.fn()
			.mockRejectedValueOnce(
				new ApiError('CARE_TASK_ALREADY_COMPLETED', 'Việc đã hoàn thành.', 409),
			)
			.mockResolvedValueOnce({ task: { id: 'task-1' }, event: null, replayed: false });
		const client = careClient({ completeCareTask });
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'care-complete-task-1-v1',
			idempotencyKey: 'care-complete-task-1-v1',
			modality: 'care',
			payload: completionPayload,
		});

		await outbox.drain();
		expect(outbox.list()[0]).toMatchObject({ status: 'failed' });

		await outbox.retryAll();
		expect(completeCareTask).toHaveBeenCalledTimes(2);
		expect(outbox.list()).toHaveLength(0);
		outbox.dispose();
	});
});

describe('offline read cache isolation and TTL', () => {
	it('keeps household scopes separate, expires stale entries and clears all', async () => {
		const cache = createReadCache(createMemoryReadCacheStore());
		const now = 1_000_000;
		await cache.write('household:hh-a:weather:current', { temp: 24.5 }, 60_000, now);
		await cache.write('household:hh-b:weather:current', { temp: 30 }, 60_000, now);

		expect(await cache.read('household:hh-a:weather:current', now + 1000)).toEqual({
			value: { temp: 24.5 },
			updatedAt: now,
		});
		expect(await cache.read('household:hh-b:weather:current', now + 1000)).toEqual({
			value: { temp: 30 },
			updatedAt: now,
		});
		expect(await cache.read('household:hh-a:weather:current', now + 60_001)).toBeNull();
		expect(await cache.read('household:hh-b:weather:current', now + 1000)).not.toBeNull();

		await cache.clear();
		expect(await cache.read('household:hh-b:weather:current', now + 1000)).toBeNull();
	});

	it('prunes only expired entries and preserves fresh ones', async () => {
		const store = createMemoryReadCacheStore();
		const cache = createReadCache(store);
		await cache.write('expired', { value: 1 }, 1000, 5000);
		await cache.write('fresh', { value: 2 }, 10_000, 5000);
		await cache.prune(6500);
		expect(await cache.read('expired', 6000)).toBeNull();
		expect(await cache.read('fresh', 6000)).toEqual({ value: { value: 2 }, updatedAt: 5000 });
	});
});
