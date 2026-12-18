import { describe, expect, it, vi } from 'vitest';
import { createCaptureStore } from '#lib/features/capture';
import type { ApiClient } from '#lib/kernel/api/client';
import { ApiError } from '#lib/kernel/api/errors';
import type {
	CaptureCommitResponse,
	CaptureSessionResponse,
	DiagnosisCaseResponse,
} from '#lib/kernel/api/types';
import { createAppOutbox } from '../app-outbox';
import { createMemoryOutboxStore, createOutbox, type OutboxHandler } from '../outbox.svelte';
import type { OutboxScope } from '../outbox-model';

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
				note: 'Tưới nước',
			},
			fieldProvenance: [],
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

function diagnosisCase(mediaId: string): DiagnosisCaseResponse {
	return {
		caseId: 'case-1',
		status: 'ANALYZING',
		subjectDomain: 'CROP',
		unitId: null,
		siteId: null,
		speciesId: null,
		originConversationId: null,
		selectedCandidateId: null,
		mediaIds: [mediaId],
		quality: null,
		candidates: [],
		disclaimer: '',
		disclaimerVersion: null,
		modelVersion: null,
		kbVersion: null,
		policyVersion: null,
		errorCode: null,
		createdAt: '2026-12-17T12:00:00.000Z',
		completedAt: null,
	};
}

function makeClient(overrides: Partial<ApiClient> = {}): ApiClient {
	return {
		createCaptureSession: vi.fn().mockResolvedValue(session),
		submitCaptureTurn: vi.fn().mockResolvedValue(session),
		confirmCapture: vi.fn().mockResolvedValue(commit),
		transcribeAudio: vi.fn(),
		uploadMediaAsset: vi.fn(),
		listDiagnosisCases: vi.fn().mockResolvedValue([]),
		createDiagnosisCase: vi.fn(),
		createAdvisoryConversation: vi.fn(),
		...overrides,
	} as unknown as ApiClient;
}

describe('offline outbox service', () => {
	it('dedupes enqueue by idempotencyKey or clientTurnId', async () => {
		const outbox = createOutbox({
			store: createMemoryOutboxStore(),
			autoDrain: false,
		});
		const first = await outbox.enqueue({
			clientTurnId: 'turn-1',
			idempotencyKey: 'key-1',
			modality: 'text',
			payload: { text: 'a' },
		});
		const sameKey = await outbox.enqueue({
			clientTurnId: 'turn-2',
			idempotencyKey: 'key-1',
			modality: 'text',
			payload: { text: 'b' },
		});
		const sameTurn = await outbox.enqueue({
			clientTurnId: 'turn-1',
			idempotencyKey: 'key-2',
			modality: 'text',
			payload: { text: 'c' },
		});
		expect(sameKey.id).toBe(first.id);
		expect(sameTurn.id).toBe(first.id);
		expect(outbox.list()).toHaveLength(1);
		outbox.dispose();
	});

	it('does not send anything while offline', async () => {
		const online = false;
		const handler = vi.fn<OutboxHandler>().mockResolvedValue('ok');
		const outbox = createOutbox({
			store: createMemoryOutboxStore(),
			handlers: { text: handler },
			isOnline: () => online,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'turn-1',
			idempotencyKey: 'key-1',
			modality: 'text',
			payload: {},
		});

		await outbox.drain();

		expect(handler).not.toHaveBeenCalled();
		expect(outbox.list()[0]).toMatchObject({ status: 'pending', attempts: 0 });
		outbox.dispose();
	});

	it('keeps a pending item on network error, stops drain, and retries in FIFO order', async () => {
		let fail = true;
		const calls: string[] = [];
		const handler = vi.fn<OutboxHandler>(async (item) => {
			calls.push(item.clientTurnId);
			if (fail && item.clientTurnId === 'turn-1') throw new TypeError('Failed to fetch');
			return 'ok';
		});
		const outbox = createOutbox({
			store: createMemoryOutboxStore(),
			handlers: { text: handler },
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'turn-1',
			idempotencyKey: 'key-1',
			modality: 'text',
			payload: {},
		});
		await outbox.enqueue({
			clientTurnId: 'turn-2',
			idempotencyKey: 'key-2',
			modality: 'text',
			payload: {},
		});

		await outbox.drain();

		expect(calls).toEqual(['turn-1']);
		const afterFailure = outbox.list();
		expect(afterFailure[0]).toMatchObject({ status: 'pending', attempts: 1 });
		expect(afterFailure[0]?.lastError).toContain('Không thể kết nối');
		expect(afterFailure[1]).toMatchObject({ status: 'pending', attempts: 0 });

		fail = false;
		calls.length = 0;
		await outbox.drain();

		expect(calls).toEqual(['turn-1', 'turn-2']);
		expect(outbox.list()).toHaveLength(0);
		outbox.dispose();
	});

	it('marks 4xx failures failed without automatic retry and manual retry reuses the same key', async () => {
		let fail = true;
		const keys: string[] = [];
		const handler = vi.fn<OutboxHandler>(async (item) => {
			keys.push(item.idempotencyKey);
			if (fail) throw new ApiError('VALIDATION_FAILED', 'Dữ liệu không hợp lệ.', 400);
			return 'ok';
		});
		const outbox = createOutbox({
			store: createMemoryOutboxStore(),
			handlers: { text: handler },
			isOnline: () => true,
			autoDrain: false,
		});
		const item = await outbox.enqueue({
			clientTurnId: 'turn-1',
			idempotencyKey: 'key-1',
			modality: 'text',
			payload: {},
		});

		await outbox.drain();

		expect(handler).toHaveBeenCalledTimes(1);
		expect(outbox.list()[0]).toMatchObject({ status: 'failed', attempts: 1 });

		await outbox.drain();
		expect(handler).toHaveBeenCalledTimes(1);

		fail = false;
		if (item.id === undefined) throw new Error('Expected outbox id');
		await outbox.retry(item.id);

		expect(keys).toEqual(['key-1', 'key-1']);
		expect(outbox.list()).toHaveLength(0);
		outbox.dispose();
	});

	it('drains sequentially in FIFO order', async () => {
		const events: string[] = [];
		const firstGate = Promise.withResolvers<void>();
		const firstStarted = Promise.withResolvers<void>();
		const handler = vi.fn<OutboxHandler>(async (item) => {
			events.push(`start:${item.clientTurnId}`);
			if (item.clientTurnId === 'turn-1') {
				firstStarted.resolve();
				await firstGate.promise;
			}
			events.push(`end:${item.clientTurnId}`);
			return 'ok';
		});
		const outbox = createOutbox({
			store: createMemoryOutboxStore(),
			handlers: { text: handler },
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'turn-1',
			idempotencyKey: 'key-1',
			modality: 'text',
			payload: {},
		});
		await outbox.enqueue({
			clientTurnId: 'turn-2',
			idempotencyKey: 'key-2',
			modality: 'text',
			payload: {},
		});

		const drain = outbox.drain();
		await firstStarted.promise;
		expect(events).toEqual(['start:turn-1']);
		firstGate.resolve();
		await drain;

		expect(events).toEqual(['start:turn-1', 'end:turn-1', 'start:turn-2', 'end:turn-2']);
		outbox.dispose();
	});
});

describe('capture and diagnosis offline outbox integration', () => {
	it('does not call confirm offline, dedupes repeat taps, then commits once online with the same key', async () => {
		let online = true;
		const client = makeClient();
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const store = createCaptureStore(client, { outbox, isOnline: () => online });
		await store.start();

		online = false;
		expect(await store.confirm()).toBeNull();
		expect(await store.confirm()).toBeNull();

		expect(client.confirmCapture).not.toHaveBeenCalled();
		expect(store.queued).toBe(true);
		const queued = outbox.list();
		expect(queued).toHaveLength(1);
		expect(queued[0]).toMatchObject({
			modality: 'confirm',
			sessionId: 'sess-1',
			status: 'pending',
		});
		expect(queued[0]?.payload).toMatchObject({ kind: 'capture_confirm', draftVersion: 2 });
		const key = queued[0]?.idempotencyKey;
		if (!key) throw new Error('Expected queued idempotency key');

		online = true;
		await outbox.drain();

		expect(client.confirmCapture).toHaveBeenCalledTimes(1);
		expect(client.confirmCapture).toHaveBeenCalledWith('sess-1', {
			draftVersion: 2,
			idempotencyKey: key,
		});
		expect(store.commit).toEqual(commit);
		expect(store.queued).toBe(false);
		expect(outbox.list()).toHaveLength(0);
		store.dispose();
		outbox.dispose();
	});

	it('marks a queued confirm failed on 4xx stale conflict and surfaces the error without infinite retry', async () => {
		let online = true;
		const confirmCapture = vi
			.fn<ApiClient['confirmCapture']>()
			.mockRejectedValueOnce(new ApiError('DRAFT_VERSION_CONFLICT', 'Bản nháp đã thay đổi.', 409));
		const client = makeClient({ confirmCapture });
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const store = createCaptureStore(client, { outbox, isOnline: () => online });
		await store.start();
		online = false;
		await store.confirm();
		online = true;
		await outbox.drain();

		expect(outbox.list()[0]).toMatchObject({ status: 'failed', attempts: 1 });
		expect(store.stale).toBe(true);
		expect(store.error).toContain('Bản nháp đã thay đổi');

		await outbox.drain();
		expect(confirmCapture).toHaveBeenCalledTimes(1);
		store.dispose();
		outbox.dispose();
	});

	it('queues an offline turn with its keys and replays it once online', async () => {
		let online = true;
		const client = makeClient();
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const store = createCaptureStore(client, { outbox, isOnline: () => online });
		await store.start();
		online = false;

		const result = await store.submitTurn({ modality: 'TEXT', text: 'Tưới nước' });

		expect(result).toBeNull();
		expect(client.submitCaptureTurn).not.toHaveBeenCalled();
		const queued = outbox.list();
		expect(queued).toHaveLength(1);
		expect(queued[0]).toMatchObject({ modality: 'text', sessionId: 'sess-1', status: 'pending' });
		const clientTurnId = queued[0]?.clientTurnId;

		online = true;
		await outbox.drain();

		expect(client.submitCaptureTurn).toHaveBeenCalledTimes(1);
		expect(client.submitCaptureTurn).toHaveBeenCalledWith('sess-1', {
			modality: 'TEXT',
			text: 'Tưới nước',
			clientTurnId,
		});
		expect(store.session?.sessionId).toBe('sess-1');
		expect(outbox.list()).toHaveLength(0);
		store.dispose();
		outbox.dispose();
	});

	it('uploads a diagnosis photo once and does not create a duplicate case after a lost response', async () => {
		const cases = new Map<string, DiagnosisCaseResponse>();
		const uploadMediaAsset = vi.fn().mockResolvedValue({ mediaId: 'media-1' });
		const listDiagnosisCases = vi.fn(async () => [...cases.values()]);
		const createDiagnosisCase = vi.fn(
			async ({ mediaIds, idempotencyKey }: { mediaIds: string[]; idempotencyKey?: string }) => {
				const existing = idempotencyKey ? cases.get(idempotencyKey) : undefined;
				const created = existing ?? diagnosisCase(mediaIds[0] ?? '');
				if (idempotencyKey) cases.set(idempotencyKey, created);
				// Simulate the server creating the case but the response being lost once.
				if (createDiagnosisCase.mock.calls.length === 1) {
					throw new TypeError('Failed to fetch');
				}
				return created;
			},
		);
		const client = makeClient({
			uploadMediaAsset,
			listDiagnosisCases,
			createDiagnosisCase,
		});
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'photo-1',
			idempotencyKey: 'photo-key-1',
			modality: 'image',
			payload: {
				kind: 'diagnosis_photo',
				file: new Blob(['leaf']),
				filename: 'leaf.png',
				purpose: 'DIAGNOSIS_PHOTO',
				unitId: 'unit-1',
				originConversationId: 'conv-1',
			},
		});

		await outbox.drain();

		expect(uploadMediaAsset).toHaveBeenCalledTimes(1);
		expect(createDiagnosisCase).toHaveBeenCalledTimes(1);
		expect(createDiagnosisCase).toHaveBeenCalledWith({
			mediaIds: ['media-1'],
			unitId: 'unit-1',
			originConversationId: 'conv-1',
			idempotencyKey: 'photo-key-1',
		});
		const pending = outbox.list()[0];
		expect(pending).toMatchObject({ status: 'pending', attempts: 1 });
		expect(pending?.payload).toMatchObject({ mediaId: 'media-1' });

		await outbox.drain();

		expect(uploadMediaAsset).toHaveBeenCalledTimes(1);
		expect(createDiagnosisCase).toHaveBeenCalledTimes(2);
		expect(cases.size).toBe(1);
		expect(outbox.list()).toHaveLength(0);
		outbox.dispose();
	});

	it('creates one linked conversation before creating a queued AI Center diagnosis case', async () => {
		const createAdvisoryConversation = vi.fn().mockResolvedValue({ id: 'conv-new' });
		const createDiagnosisCase = vi.fn(async () => diagnosisCase('media-1'));
		const client = makeClient({
			uploadMediaAsset: vi.fn().mockResolvedValue({ mediaId: 'media-1' }),
			createAdvisoryConversation,
			createDiagnosisCase,
		});
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'photo-ai',
			idempotencyKey: 'photo-ai-key',
			modality: 'image',
			payload: {
				kind: 'diagnosis_photo',
				file: new Blob(['leaf']),
				filename: 'leaf.png',
				purpose: 'DIAGNOSIS_PHOTO',
				linkConversation: true,
			},
		});

		await outbox.drain();

		expect(createAdvisoryConversation).toHaveBeenCalledTimes(1);
		expect(createDiagnosisCase).toHaveBeenCalledWith({
			mediaIds: ['media-1'],
			originConversationId: 'conv-new',
			idempotencyKey: 'photo-ai-key',
		});
		expect(outbox.list()).toHaveLength(0);
		outbox.dispose();
	});
});

describe('offline outbox scope, recovery and reload', () => {
	it('scopes list/drain/retry/discard to the current household/account and clears storage', async () => {
		let scope: OutboxScope | null = { householdId: 'hh-a', accountId: 'acc-a' };
		const handler = vi.fn<OutboxHandler>().mockResolvedValue('ok');
		const store = createMemoryOutboxStore();
		const outbox = createOutbox({
			store,
			handlers: { confirm: handler },
			isOnline: () => true,
			autoDrain: false,
			getScope: () => scope,
		});
		const item = await outbox.enqueue({
			clientTurnId: 'confirm-a',
			idempotencyKey: 'key-a',
			sessionId: 'sess-a',
			modality: 'confirm',
			payload: { kind: 'capture_confirm', draftVersion: 1 },
		});
		expect(item).toMatchObject({ householdId: 'hh-a', accountId: 'acc-a' });
		if (item.id === undefined) throw new Error('Expected outbox id');

		scope = { householdId: 'hh-b', accountId: 'acc-b' };
		expect(outbox.items).toHaveLength(0);
		expect(outbox.list()).toHaveLength(0);
		await outbox.drain();
		expect(handler).not.toHaveBeenCalled();
		await outbox.retry(item.id);
		await outbox.discard(item.id);
		expect(await store.list()).toHaveLength(1);

		const itemB = await outbox.enqueue({
			clientTurnId: 'confirm-a',
			idempotencyKey: 'key-a',
			sessionId: 'sess-b',
			modality: 'confirm',
			payload: { kind: 'capture_confirm', draftVersion: 1 },
		});
		expect(itemB.id).not.toBe(item.id);
		expect(itemB).toMatchObject({ householdId: 'hh-b', accountId: 'acc-b' });
		expect(outbox.items).toHaveLength(1);
		expect(await store.list()).toHaveLength(2);

		await outbox.clear();
		expect(await store.list()).toHaveLength(0);
		expect(outbox.items).toHaveLength(0);
		outbox.dispose();
	});

	it('retries a network failure automatically while navigator stays online', async () => {
		let fail = true;
		const handler = vi.fn<OutboxHandler>(async () => {
			if (fail) {
				fail = false;
				throw new TypeError('Failed to fetch');
			}
			return 'ok';
		});
		const outbox = createOutbox({
			store: createMemoryOutboxStore(),
			handlers: { text: handler },
			isOnline: () => true,
			autoDrain: true,
			retryDelayMs: 5,
			maxRetryDelayMs: 20,
			onlineTarget: null,
		});
		await outbox.enqueue({
			clientTurnId: 'turn-1',
			idempotencyKey: 'key-1',
			modality: 'text',
			payload: {},
		});
		await vi.waitFor(
			() => {
				expect(handler).toHaveBeenCalledTimes(2);
				expect(outbox.list()).toHaveLength(0);
			},
			{ timeout: 1000, interval: 5 },
		);
		outbox.dispose();
	});

	it('adopts persisted capture items on mount and applies processed result after drain', async () => {
		const client = makeClient();
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => true,
			autoDrain: false,
		});
		await outbox.enqueue({
			clientTurnId: 'confirm-1',
			idempotencyKey: 'key-confirm',
			sessionId: 'sess-1',
			modality: 'confirm',
			payload: { kind: 'capture_confirm', draftVersion: 2 },
		});
		const capture = createCaptureStore(client, { outbox, isOnline: () => true });
		await outbox.ready();
		await vi.waitFor(() => expect(capture.queued).toBe(true));

		await outbox.drain();

		expect(client.confirmCapture).toHaveBeenCalledTimes(1);
		expect(capture.commit).toEqual(commit);
		expect(capture.queued).toBe(false);
		capture.dispose();
		outbox.dispose();
	});

	it('shares one server capture session across offline turns queued before a session exists', async () => {
		let online = false;
		const sharedSession: CaptureSessionResponse = { ...session, sessionId: 'sess-shared' };
		const createCaptureSession = vi
			.fn<ApiClient['createCaptureSession']>()
			.mockResolvedValue(sharedSession);
		const submitCaptureTurn = vi
			.fn<ApiClient['submitCaptureTurn']>()
			.mockResolvedValue(sharedSession);
		const client = makeClient({ createCaptureSession, submitCaptureTurn });
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const capture = createCaptureStore(client, { outbox, isOnline: () => online });

		expect(await capture.submitTurn({ modality: 'TEXT', text: 'Tưới nước' })).toBeNull();
		expect(await capture.submitTurn({ modality: 'TEXT', text: 'Bón phân' })).toBeNull();
		const queued = outbox.list();
		expect(queued).toHaveLength(2);
		expect(queued[0]?.clientSessionId).toBeTruthy();
		expect(queued[1]?.clientSessionId).toBe(queued[0]?.clientSessionId);
		expect(queued.every((item) => item.sessionId === undefined)).toBe(true);

		online = true;
		await outbox.drain();

		expect(createCaptureSession).toHaveBeenCalledTimes(1);
		expect(submitCaptureTurn).toHaveBeenCalledTimes(2);
		expect(submitCaptureTurn.mock.calls[0]?.[0]).toBe('sess-shared');
		expect(submitCaptureTurn.mock.calls[1]?.[0]).toBe('sess-shared');
		expect(submitCaptureTurn.mock.calls[0]?.[1]).toMatchObject({ text: 'Tưới nước' });
		expect(submitCaptureTurn.mock.calls[1]?.[1]).toMatchObject({ text: 'Bón phân' });
		expect(outbox.list()).toHaveLength(0);
		capture.dispose();
		outbox.dispose();
	});

	it('discards owned queued items when the capture store resets', async () => {
		const online = false;
		const client = makeClient();
		const outbox = createAppOutbox(client, {
			store: createMemoryOutboxStore(),
			isOnline: () => online,
			autoDrain: false,
		});
		const capture = createCaptureStore(client, { outbox, isOnline: () => online });
		await capture.submitTurn({ modality: 'TEXT', text: 'Tưới nước' });
		expect(outbox.list()).toHaveLength(1);

		capture.reset();
		await vi.waitFor(() => expect(outbox.list()).toHaveLength(0));
		capture.dispose();
		outbox.dispose();
	});
});
