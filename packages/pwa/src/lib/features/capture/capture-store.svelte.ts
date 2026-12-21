import type { ApiClient } from '#lib/kernel/api/client';
import { ApiError, apiErrorMessage } from '#lib/kernel/api/errors';
import type {
	CaptureCommitResponse,
	CaptureSessionResponse,
	ConfirmCaptureRequest,
	CorrectCaptureFieldRequest,
	CreateCaptureSessionRequest,
	SubmitCaptureTurnRequest,
} from '#lib/kernel/api/types';
import {
	isNavigatorOnline,
	isNetworkError,
	type OutboxEvent,
	type OutboxService,
} from '#lib/offline/outbox.svelte';
import type { OutboxItem } from '#lib/offline/outbox-model';
import {
	type CaptureConfirmPayload,
	type CaptureTurnPayload,
	isCaptureOutboxPayload,
	outboxPayloadKind,
	type VoiceAudioPayload,
} from '#lib/offline/outbox-payloads';
import {
	createIdempotencyKey,
	isStaleConflict,
	mapCaptureSessionToDraft,
	slotErrorsFromApiError,
} from './capture-session';
import type { DraftSlotError, EntityDraft } from './types';

interface PendingConfirmation {
	draftVersion: number;
	key: string;
}

export interface CaptureStoreOptions {
	outbox?: OutboxService;
	isOnline?: () => boolean;
	/** Restrict adopted outbox items to this capture session (loaded assistant proposals). */
	sessionId?: string;
}

export interface CaptureStore {
	readonly session: CaptureSessionResponse | null;
	readonly draft: EntityDraft | null;
	readonly loading: boolean;
	readonly error: string;
	readonly stale: boolean;
	readonly slotErrors: DraftSlotError[];
	readonly queued: boolean;
	readonly commit: CaptureCommitResponse | null;
	start(context?: CreateCaptureSessionRequest): Promise<CaptureSessionResponse>;
	/** Adopt an existing proposal session (e.g. captureSessionId from the Assistant). */
	load(sessionId: string): Promise<CaptureSessionResponse | null>;
	submitTurn(input: SubmitCaptureTurnRequest): Promise<CaptureSessionResponse | null>;
	submitVoiceAudio(audio: Blob): Promise<void>;
	correctField(input: CorrectCaptureFieldRequest): Promise<CaptureSessionResponse | null>;
	confirm(): Promise<CaptureCommitResponse | null>;
	reload(): Promise<CaptureSessionResponse | null>;
	cancel(): Promise<CaptureSessionResponse | null>;
	clearError(): void;
	reset(): void;
	dispose(): void;
}

const OFFLINE_MESSAGE = 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.';

function offlineError(): ApiError {
	return new ApiError('NETWORK_ERROR', OFFLINE_MESSAGE, 0);
}

function modalityForTurn(input: SubmitCaptureTurnRequest): 'voice' | 'text' | 'chip' {
	if (input.modality === 'VOICE') return 'voice';
	if (input.modality === 'CHIP') return 'chip';
	return 'text';
}

function contextFromItem(item: OutboxItem): CreateCaptureSessionRequest | null {
	if (!item.payload || typeof item.payload !== 'object' || !('context' in item.payload))
		return null;
	const context = item.payload.context;
	return context && typeof context === 'object' ? (context as CreateCaptureSessionRequest) : null;
}

/**
 * Reactive capture session state on top of the real backend API.
 * Never commits without an explicit confirm() call; retries reuse the same
 * idempotencyKey for the same draftVersion. When an outbox is provided, turns
 * and confirms that happen offline (or hit a network error) are queued instead
 * of calling the API, and the same keys are replayed on drain. Persisted queue
 * items of the current household are adopted on mount so reloads keep ownership.
 */
export function createCaptureStore(
	client: ApiClient,
	options: CaptureStoreOptions = {},
): CaptureStore {
	let session = $state<CaptureSessionResponse | null>(null);
	let draft = $state<EntityDraft | null>(null);
	let loading = $state(false);
	let error = $state('');
	let stale = $state(false);
	let slotErrors = $state<DraftSlotError[]>([]);
	let queued = $state(false);
	let commit = $state<CaptureCommitResponse | null>(null);
	let pendingConfirmation: PendingConfirmation | null = null;
	let turnSeq = 0;
	let lastContext: CreateCaptureSessionRequest = { screen: 'voice' };
	let pendingSessionId: string | null = null;
	let pendingClientSessionId: string | null = null;
	let boundSessionId: string | null = options.sessionId ?? null;
	let disposed = false;
	const outbox = options.outbox;
	const isOnline = options.isOnline ?? isNavigatorOnline;
	const ownedOutboxIds = new Set<number>();

	function setSession(next: CaptureSessionResponse | null): void {
		session = next;
		draft = mapCaptureSessionToDraft(next);
		adoptQueuedItems();
	}

	function refreshQueued(): void {
		queued = ownedOutboxIds.size > 0;
	}

	function trackQueued(item: OutboxItem): void {
		if (item.id !== undefined) ownedOutboxIds.add(item.id);
		queued = true;
	}

	function adoptQueuedItems(): void {
		if (!outbox || disposed) return;
		const candidates = outbox
			.list()
			.filter((item) => item.id !== undefined && isCaptureOutboxPayload(item.payload));
		const sessionId = boundSessionId ?? session?.sessionId ?? pendingSessionId;
		let items: OutboxItem[];
		if (sessionId) {
			items = candidates.filter((item) => item.sessionId === sessionId);
		} else {
			const unbound = candidates.filter((item) => !item.sessionId);
			if (unbound.length > 0) {
				const group = pendingClientSessionId ?? unbound[0]?.clientSessionId ?? null;
				items = group ? unbound.filter((item) => item.clientSessionId === group) : unbound;
			} else {
				const firstSessionId = candidates[0]?.sessionId ?? null;
				items = firstSessionId
					? candidates.filter((item) => item.sessionId === firstSessionId)
					: [];
			}
		}
		const matchingIds = new Set(items.map((item) => item.id));
		for (const ownedId of [...ownedOutboxIds]) {
			if (!matchingIds.has(ownedId)) ownedOutboxIds.delete(ownedId);
		}
		for (const item of items) {
			if (item.id === undefined) continue;
			ownedOutboxIds.add(item.id);
			if (!session) {
				if (!pendingSessionId && item.sessionId) pendingSessionId = item.sessionId;
				if (!pendingClientSessionId && item.clientSessionId) {
					pendingClientSessionId = item.clientSessionId;
				}
				const context = contextFromItem(item);
				if (context) lastContext = context;
			}
		}
		refreshQueued();
	}

	async function discardIds(ids: number[]): Promise<void> {
		if (!outbox) return;
		for (const id of ids) {
			try {
				await outbox.discard(id);
			} catch {
				// Best-effort cleanup; the in-memory state is already cleared.
			}
		}
	}

	function applyOutboxEvent(event: OutboxEvent): void {
		if (event.type === 'changed') {
			const remaining = event.items.some(
				(item) => item.id !== undefined && ownedOutboxIds.has(item.id),
			);
			queued = remaining;
			return;
		}
		const id = event.item.id;
		if (id === undefined || !ownedOutboxIds.has(id)) return;
		const kind = outboxPayloadKind(event.item.payload);
		if (event.type === 'processed') {
			ownedOutboxIds.delete(id);
			refreshQueued();
			if (kind === 'capture_confirm') {
				if (event.result && typeof event.result === 'object') {
					commit = event.result as CaptureCommitResponse;
					pendingConfirmation = null;
					stale = false;
					slotErrors = [];
					error = '';
				}
			} else if (
				(kind === 'capture_turn' || kind === 'voice_audio') &&
				event.result &&
				typeof event.result === 'object'
			) {
				setSession(event.result as CaptureSessionResponse);
				pendingSessionId = null;
				pendingClientSessionId = null;
				stale = false;
				slotErrors = [];
				error = '';
			}
			return;
		}
		if (event.item.status === 'failed') {
			ownedOutboxIds.delete(id);
			refreshQueued();
			error = apiErrorMessage(event.error);
			slotErrors = slotErrorsFromApiError(event.error);
			if (kind === 'capture_confirm' && isStaleConflict(event.error)) {
				stale = true;
				pendingConfirmation = null;
			}
		}
	}

	async function enqueueConfirm(sessionId: string, body: ConfirmCaptureRequest): Promise<void> {
		if (!outbox) return;
		const payload: CaptureConfirmPayload = {
			kind: 'capture_confirm',
			draftVersion: body.draftVersion,
		};
		const item = await outbox.enqueue({
			clientTurnId: body.idempotencyKey,
			idempotencyKey: body.idempotencyKey,
			sessionId,
			modality: 'confirm',
			payload,
		});
		trackQueued(item);
		error = '';
		stale = false;
		slotErrors = [];
	}

	async function queueTurn(input: SubmitCaptureTurnRequest, sessionId?: string): Promise<null> {
		if (!outbox) throw offlineError();
		const clientTurnId = input.clientTurnId ?? `turn-${Date.now()}-${++turnSeq}`;
		const activeSessionId = sessionId ?? pendingSessionId ?? undefined;
		let clientSessionId: string | undefined;
		if (!activeSessionId) {
			pendingClientSessionId ??= createIdempotencyKey();
			clientSessionId = pendingClientSessionId;
		}
		const payload: CaptureTurnPayload = {
			kind: 'capture_turn',
			input: { ...input, clientTurnId },
			context: lastContext,
		};
		const item = await outbox.enqueue({
			clientTurnId,
			idempotencyKey: createIdempotencyKey(),
			sessionId: activeSessionId,
			clientSessionId,
			modality: modalityForTurn(input),
			payload,
		});
		trackQueued(item);
		error = '';
		stale = false;
		slotErrors = [];
		return null;
	}

	async function queueVoiceAudio(audio: Blob): Promise<void> {
		if (!outbox) throw offlineError();
		const clientTurnId = `turn-${Date.now()}-${++turnSeq}`;
		const activeSessionId = session?.sessionId ?? pendingSessionId ?? undefined;
		let clientSessionId: string | undefined;
		if (!activeSessionId) {
			pendingClientSessionId ??= createIdempotencyKey();
			clientSessionId = pendingClientSessionId;
		}
		const payload: VoiceAudioPayload = {
			kind: 'voice_audio',
			audio,
			input: { modality: 'VOICE', clientTurnId },
			context: lastContext,
		};
		const item = await outbox.enqueue({
			clientTurnId,
			idempotencyKey: createIdempotencyKey(),
			sessionId: activeSessionId,
			clientSessionId,
			modality: 'voice',
			payload,
		});
		trackQueued(item);
		error = '';
		stale = false;
		slotErrors = [];
	}

	async function discardSessionItems(sessionId: string): Promise<void> {
		if (!outbox) return;
		const targets = outbox
			.list(sessionId)
			.filter((item) => item.id !== undefined && isCaptureOutboxPayload(item.payload));
		for (const item of targets) {
			if (item.id !== undefined) {
				ownedOutboxIds.delete(item.id);
				await outbox.discard(item.id);
			}
		}
		refreshQueued();
	}

	async function start(context: CreateCaptureSessionRequest = { screen: 'voice' }) {
		lastContext = context;
		boundSessionId = null;
		loading = true;
		try {
			const next = await client.createCaptureSession(context);
			setSession(next);
			error = '';
			stale = false;
			slotErrors = [];
			pendingConfirmation = null;
			commit = null;
			pendingSessionId = null;
			pendingClientSessionId = null;
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
			slotErrors = slotErrorsFromApiError(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	async function load(sessionId: string): Promise<CaptureSessionResponse | null> {
		boundSessionId = sessionId;
		adoptQueuedItems();
		loading = true;
		try {
			const next = await client.getCaptureSession(sessionId);
			setSession(next);
			error = '';
			stale = false;
			slotErrors = [];
			commit = null;
			pendingConfirmation = null;
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
			slotErrors = slotErrorsFromApiError(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	async function submitTurn(
		input: SubmitCaptureTurnRequest,
	): Promise<CaptureSessionResponse | null> {
		if (!input.clientTurnId) {
			turnSeq += 1;
			input = { ...input, clientTurnId: `turn-${Date.now()}-${turnSeq}` };
		}
		loading = true;
		try {
			if (!session) {
				if (!isOnline()) return await queueTurn(input);
				try {
					await start(lastContext);
				} catch (cause) {
					if (isNetworkError(cause) && outbox) return await queueTurn(input);
					if (isNetworkError(cause)) {
						error = apiErrorMessage(cause);
						throw cause;
					}
					throw cause;
				}
			}
			const sessionId = session?.sessionId;
			if (!sessionId) throw new Error('Capture session was not created');
			if (!isOnline()) return await queueTurn(input, sessionId);
			try {
				const next = await client.submitCaptureTurn(sessionId, input);
				setSession(next);
				error = '';
				stale = false;
				slotErrors = [];
				return next;
			} catch (cause) {
				if (isNetworkError(cause) && outbox) return await queueTurn(input, sessionId);
				error = apiErrorMessage(cause);
				slotErrors = slotErrorsFromApiError(cause);
				throw cause;
			}
		} finally {
			loading = false;
		}
	}

	async function correctField(input: CorrectCaptureFieldRequest) {
		if (!session) return null;
		loading = true;
		try {
			const next = await client.correctCaptureField(session.sessionId, input);
			setSession(next);
			error = '';
			stale = false;
			slotErrors = [];
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
			slotErrors = slotErrorsFromApiError(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	async function confirm(): Promise<CaptureCommitResponse | null> {
		if (!session) return null;
		const current = session;
		if (!pendingConfirmation || pendingConfirmation.draftVersion !== current.draftVersion) {
			pendingConfirmation = {
				draftVersion: current.draftVersion,
				key: createIdempotencyKey(),
			};
		}
		const body: ConfirmCaptureRequest = {
			draftVersion: pendingConfirmation.draftVersion,
			idempotencyKey: pendingConfirmation.key,
		};
		if (!isOnline()) {
			if (!outbox) throw offlineError();
			await enqueueConfirm(current.sessionId, body);
			return null;
		}
		loading = true;
		error = '';
		try {
			const result = await client.confirmCapture(current.sessionId, body);
			if (outbox) {
				try {
					await outbox.discardByKey(body.idempotencyKey);
				} catch {
					// Best-effort cleanup; the server response is already committed.
				}
			}
			commit = result;
			pendingConfirmation = null;
			stale = false;
			slotErrors = [];
			return result;
		} catch (cause) {
			if (isNetworkError(cause) && outbox) {
				await enqueueConfirm(current.sessionId, body);
				return null;
			}
			if (outbox) {
				try {
					await outbox.discardByKey(body.idempotencyKey);
				} catch {
					// Best-effort cleanup.
				}
			}
			if (isStaleConflict(cause)) {
				stale = true;
				pendingConfirmation = null;
			}
			error = apiErrorMessage(cause);
			slotErrors = slotErrorsFromApiError(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	async function reload() {
		if (!session) return null;
		loading = true;
		try {
			const next = await client.getCaptureSession(session.sessionId);
			setSession(next);
			stale = false;
			error = '';
			slotErrors = [];
			pendingConfirmation = null;
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
			slotErrors = slotErrorsFromApiError(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	async function cancel() {
		if (!session) return null;
		const sessionId = session.sessionId;
		await discardSessionItems(sessionId);
		loading = true;
		try {
			const next = await client.cancelCapture(sessionId);
			setSession(next);
			pendingConfirmation = null;
			stale = false;
			error = '';
			slotErrors = [];
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
			slotErrors = slotErrorsFromApiError(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	function clearError(): void {
		error = '';
		slotErrors = [];
	}

	function reset(): void {
		const ids = [...ownedOutboxIds];
		session = null;
		draft = null;
		boundSessionId = null;
		loading = false;
		error = '';
		stale = false;
		slotErrors = [];
		queued = false;
		commit = null;
		pendingConfirmation = null;
		pendingSessionId = null;
		pendingClientSessionId = null;
		ownedOutboxIds.clear();
		void discardIds(ids);
	}

	function dispose(): void {
		// Pending items stay persisted so reload/other screens can adopt and drain them.
		disposed = true;
		unsubscribeOutbox?.();
		ownedOutboxIds.clear();
	}

	adoptQueuedItems();
	const unsubscribeOutbox = outbox?.subscribe(applyOutboxEvent);
	void outbox?.ready().then(() => {
		adoptQueuedItems();
	});

	return {
		get session() {
			return session;
		},
		get draft() {
			return draft;
		},
		get loading() {
			return loading;
		},
		get error() {
			return error;
		},
		get stale() {
			return stale;
		},
		get slotErrors() {
			return slotErrors;
		},
		get queued() {
			return queued;
		},
		get commit() {
			return commit;
		},
		start,
		load,
		submitTurn,

		submitVoiceAudio: queueVoiceAudio,
		correctField,
		confirm,
		reload,
		cancel,
		clearError,
		reset,
		dispose,
	};
}
