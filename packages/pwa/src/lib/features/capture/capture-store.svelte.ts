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
	outboxPayloadKind,
	type VoiceAudioPayload,
} from '#lib/offline/outbox-payloads';
import { createIdempotencyKey, isStaleConflict, mapCaptureSessionToDraft } from './capture-session';
import type { EntityDraft } from './types';

interface PendingConfirmation {
	draftVersion: number;
	key: string;
}

export interface CaptureStoreOptions {
	outbox?: OutboxService;
	isOnline?: () => boolean;
}

export interface CaptureStore {
	readonly session: CaptureSessionResponse | null;
	readonly draft: EntityDraft | null;
	readonly loading: boolean;
	readonly error: string;
	readonly stale: boolean;
	readonly queued: boolean;
	readonly commit: CaptureCommitResponse | null;
	start(context?: CreateCaptureSessionRequest): Promise<CaptureSessionResponse>;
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

/**
 * Reactive capture session state on top of the real backend API.
 * Never commits without an explicit confirm() call; retries reuse the same
 * idempotencyKey for the same draftVersion. When an outbox is provided, turns
 * and confirms that happen offline (or hit a network error) are queued instead
 * of calling the API, and the same keys are replayed on drain.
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
	let queued = $state(false);
	let commit = $state<CaptureCommitResponse | null>(null);
	let pendingConfirmation: PendingConfirmation | null = null;
	let turnSeq = 0;
	let lastContext: CreateCaptureSessionRequest = { screen: 'voice' };
	const outbox = options.outbox;
	const isOnline = options.isOnline ?? isNavigatorOnline;
	const ownedOutboxIds = new Set<number>();

	function setSession(next: CaptureSessionResponse | null): void {
		session = next;
		draft = mapCaptureSessionToDraft(next);
	}

	function refreshQueued(): void {
		queued = ownedOutboxIds.size > 0;
	}

	function trackQueued(item: OutboxItem): void {
		if (item.id !== undefined) ownedOutboxIds.add(item.id);
		queued = true;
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
					error = '';
				}
			} else if (
				(kind === 'capture_turn' || kind === 'voice_audio') &&
				event.result &&
				typeof event.result === 'object'
			) {
				setSession(event.result as CaptureSessionResponse);
				stale = false;
				error = '';
			}
			return;
		}
		if (event.item.status === 'failed') {
			ownedOutboxIds.delete(id);
			refreshQueued();
			error = apiErrorMessage(event.error);
			if (kind === 'capture_confirm' && isStaleConflict(event.error)) {
				stale = true;
				pendingConfirmation = null;
			}
		}
	}

	const unsubscribeOutbox = outbox?.subscribe(applyOutboxEvent);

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
	}

	async function queueTurn(input: SubmitCaptureTurnRequest, sessionId?: string): Promise<null> {
		if (!outbox) throw offlineError();
		const clientTurnId = input.clientTurnId ?? `turn-${Date.now()}-${++turnSeq}`;
		const payload: CaptureTurnPayload = {
			kind: 'capture_turn',
			input: { ...input, clientTurnId },
			context: lastContext,
		};
		const item = await outbox.enqueue({
			clientTurnId,
			idempotencyKey: createIdempotencyKey(),
			sessionId,
			modality: modalityForTurn(input),
			payload,
		});
		trackQueued(item);
		error = '';
		stale = false;
		return null;
	}

	async function queueVoiceAudio(audio: Blob): Promise<void> {
		if (!outbox) throw offlineError();
		const clientTurnId = `turn-${Date.now()}-${++turnSeq}`;
		const payload: VoiceAudioPayload = {
			kind: 'voice_audio',
			audio,
			input: { modality: 'VOICE', clientTurnId },
			context: lastContext,
		};
		const item = await outbox.enqueue({
			clientTurnId,
			idempotencyKey: createIdempotencyKey(),
			sessionId: session?.sessionId,
			modality: 'voice',
			payload,
		});
		trackQueued(item);
		error = '';
		stale = false;
	}

	async function discardSessionConfirms(sessionId: string): Promise<void> {
		if (!outbox) return;
		const confirms = outbox
			.list(sessionId)
			.filter((item) => item.modality === 'confirm' && item.id !== undefined);
		for (const item of confirms) {
			if (item.id !== undefined) {
				ownedOutboxIds.delete(item.id);
				await outbox.discard(item.id);
			}
		}
		refreshQueued();
	}

	async function start(context: CreateCaptureSessionRequest = { screen: 'voice' }) {
		lastContext = context;
		loading = true;
		try {
			const next = await client.createCaptureSession(context);
			setSession(next);
			error = '';
			stale = false;
			pendingConfirmation = null;
			commit = null;
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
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
				return next;
			} catch (cause) {
				if (isNetworkError(cause) && outbox) return await queueTurn(input, sessionId);
				error = apiErrorMessage(cause);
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
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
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
			pendingConfirmation = null;
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	async function cancel() {
		if (!session) return null;
		const sessionId = session.sessionId;
		await discardSessionConfirms(sessionId);
		loading = true;
		try {
			const next = await client.cancelCapture(sessionId);
			setSession(next);
			pendingConfirmation = null;
			stale = false;
			error = '';
			return next;
		} catch (cause) {
			error = apiErrorMessage(cause);
			throw cause;
		} finally {
			loading = false;
		}
	}

	function clearError(): void {
		error = '';
	}

	function reset(): void {
		session = null;
		draft = null;
		loading = false;
		error = '';
		stale = false;
		queued = false;
		commit = null;
		pendingConfirmation = null;
		ownedOutboxIds.clear();
	}

	function dispose(): void {
		unsubscribeOutbox?.();
		ownedOutboxIds.clear();
	}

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
		get queued() {
			return queued;
		},
		get commit() {
			return commit;
		},
		start,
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
