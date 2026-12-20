import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/kernel/api/client';
import { ApiError } from '#lib/kernel/api/errors';
import type {
	CaptureCommitResponse,
	CaptureSessionResponse,
	ConfirmCaptureRequest,
} from '#lib/kernel/api/types';
import { createMemoryOutboxStore, createOutbox, type OutboxItem } from '#lib/offline';
import { createCaptureStore } from '../capture-store.svelte';

const session: CaptureSessionResponse = {
	sessionId: 'sess-1',
	state: 'CONFIRMING',
	draftVersion: 2,
	schemaVersion: 1,
	context: {},
	expiresAt: '2026-12-17T13:00:00.000Z',
	discardReason: null,
	assistantQuestion: null,
	options: [],
	drafts: [
		{
			draftId: 'draft-1',
			operation: 'CREATE',
			entityType: 'EVENT_LOG',
			payload: {
				intent: 'log_care_event',
				eventType: 'watering',
				siteId: 'site-1',
				note: 'Tưới nước',
			},
			fieldProvenance: [
				{ path: 'eventType', value: 'watering', source: 'user_voice', status: 'auto' },
			],
			missingRequired: [],
			missingRecommended: [],
			warnings: [],
			status: 'AWAITING_CONFIRM',
		},
	],
	turns: [],
};

const commit: CaptureCommitResponse = {
	commitId: 'commit-1',
	sessionId: 'sess-1',
	status: 'COMMITTED',
	createdRefs: [],
	idempotencyKey: 'capture-key',
	committedAt: '2026-12-17T12:00:00.000Z',
};

function fakeClient(overrides: Partial<ApiClient> = {}): ApiClient {
	return {
		createCaptureSession: vi.fn().mockResolvedValue(session),
		getCaptureSession: vi.fn().mockResolvedValue(session),
		submitCaptureTurn: vi.fn().mockResolvedValue(session),
		correctCaptureField: vi.fn().mockResolvedValue(session),
		confirmCapture: vi.fn().mockResolvedValue(commit),
		cancelCapture: vi.fn().mockResolvedValue({ ...session, state: 'DISCARDED' }),
		transcribeAudio: vi.fn(),
		...overrides,
	} as unknown as ApiClient;
}

describe('capture store', () => {
	it('creates a session, maps the draft, and corrects a field through the API', async () => {
		const client = fakeClient();
		const store = createCaptureStore(client);

		await store.start({ screen: 'voice' });
		expect(store.session?.sessionId).toBe('sess-1');
		expect(store.draft?.draft_version).toBe(2);

		await store.correctField({
			draftId: 'draft-1',
			path: 'eventType',
			value: 'weeding',
			source: 'user_text',
		});
		expect(client.correctCaptureField).toHaveBeenCalledWith('sess-1', {
			draftId: 'draft-1',
			path: 'eventType',
			value: 'weeding',
			source: 'user_text',
		});
	});

	it('retries confirm with the same idempotencyKey for the same draft version', async () => {
		const confirmCapture = vi
			.fn<ApiClient['confirmCapture']>()
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce(commit);
		const client = fakeClient({ confirmCapture });
		const store = createCaptureStore(client);
		await store.start();

		await expect(store.confirm()).rejects.toBeInstanceOf(TypeError);
		expect(store.error).toContain('Không thể kết nối');
		expect(store.session).not.toBeNull();

		await expect(store.confirm()).resolves.toEqual(commit);
		const first = confirmCapture.mock.calls[0][1] as ConfirmCaptureRequest;
		const second = confirmCapture.mock.calls[1][1] as ConfirmCaptureRequest;
		expect(first.idempotencyKey).toMatch(/^capture-/);
		expect(second.idempotencyKey).toBe(first.idempotencyKey);
		expect(store.commit?.commitId).toBe('commit-1');
		expect(store.error).toBe('');
	});

	it('calls cancel and maps the discarded session', async () => {
		const client = fakeClient();
		const store = createCaptureStore(client);
		await store.start();

		const cancelled = await store.cancel();
		expect(client.cancelCapture).toHaveBeenCalledWith('sess-1');
		expect(cancelled?.state).toBe('DISCARDED');
		expect(store.session?.state).toBe('DISCARDED');
	});

	it('marks stale on 409 DRAFT_VERSION_CONFLICT and reloads the latest version', async () => {
		const confirmCapture = vi
			.fn<ApiClient['confirmCapture']>()
			.mockRejectedValueOnce(new ApiError('DRAFT_VERSION_CONFLICT', 'Bản nháp đã thay đổi.', 409));
		const originalDraft = session.drafts[0];
		if (!originalDraft) throw new Error('Expected draft');
		const reloaded: CaptureSessionResponse = {
			...session,
			draftVersion: 3,
			drafts: [{ ...originalDraft, payload: { ...originalDraft.payload, eventType: 'weeding' } }],
		};
		const client = fakeClient({
			confirmCapture,
			getCaptureSession: vi.fn().mockResolvedValue(reloaded),
		});
		const store = createCaptureStore(client);
		await store.start();

		await expect(store.confirm()).rejects.toMatchObject({ status: 409 });
		expect(store.stale).toBe(true);
		expect(store.error).toContain('Bản nháp đã thay đổi');

		await store.reload();
		expect(store.stale).toBe(false);
		expect(store.error).toBe('');
		expect(store.draft?.draft_version).toBe(3);

		await store.confirm();
		const nextKey = confirmCapture.mock.calls.at(-1)?.[1] as ConfirmCaptureRequest;
		const staleKey = confirmCapture.mock.calls[0][1] as ConfirmCaptureRequest;
		expect(nextKey.draftVersion).toBe(3);
		expect(nextKey.idempotencyKey).not.toBe(staleKey.idempotencyKey);
	});

	function queuedConfirm(id: number, sessionId: string): OutboxItem {
		return {
			id,
			clientTurnId: `turn-${id}`,
			idempotencyKey: `key-${id}`,
			sessionId,
			modality: 'confirm',
			payload: { kind: 'capture_confirm', draftVersion: 2 },
			status: 'pending',
			attempts: 0,
			createdAt: 1_800_000_000_000 + id,
		};
	}

	it('adopts only outbox items for the bound session and ignores other sessions', async () => {
		const outbox = createOutbox({
			store: createMemoryOutboxStore([queuedConfirm(1, 'sess-1'), queuedConfirm(2, 'sess-2')]),
			autoDrain: false,
			handlers: {
				confirm: async (item) =>
					item.sessionId === 'sess-1'
						? commit
						: { ...commit, commitId: 'commit-2', sessionId: 'sess-2' },
			},
		});
		const store = createCaptureStore(fakeClient(), { outbox, sessionId: 'sess-1' });
		await outbox.ready();
		await vi.waitFor(() => expect(store.queued).toBe(true));

		await outbox.drain();

		expect(store.commit?.commitId).toBe('commit-1');
		expect(store.queued).toBe(false);
		outbox.dispose();
	});

	it('does not adopt another session outbox when the bound session has no items', async () => {
		const outbox = createOutbox({
			store: createMemoryOutboxStore([queuedConfirm(2, 'sess-2')]),
			autoDrain: false,
			handlers: {
				confirm: async () => ({ ...commit, commitId: 'commit-2', sessionId: 'sess-2' }),
			},
		});
		const store = createCaptureStore(fakeClient(), { outbox, sessionId: 'sess-1' });
		await outbox.ready();
		await Promise.resolve();
		expect(store.queued).toBe(false);

		await outbox.drain();

		expect(store.commit).toBeNull();
		outbox.dispose();
	});

	it('loads an existing assistant proposal session without creating or committing anything', async () => {
		const client = fakeClient({
			getCaptureSession: vi.fn().mockResolvedValue(session),
		});
		const store = createCaptureStore(client);

		const loaded = await store.load('sess-1');

		expect(loaded?.sessionId).toBe('sess-1');
		expect(client.getCaptureSession).toHaveBeenCalledWith('sess-1');
		expect(client.createCaptureSession).not.toHaveBeenCalled();
		expect(client.confirmCapture).not.toHaveBeenCalled();
		expect(store.draft?.draft_version).toBe(2);
		expect(store.commit).toBeNull();
	});
});
