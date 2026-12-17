import type { ApiClient } from '#lib/kernel/api/client';
import { apiErrorMessage } from '#lib/kernel/api/errors';
import type {
	CaptureCommitResponse,
	CaptureSessionResponse,
	ConfirmCaptureRequest,
	CorrectCaptureFieldRequest,
	CreateCaptureSessionRequest,
	SubmitCaptureTurnRequest,
} from '#lib/kernel/api/types';
import { createIdempotencyKey, isStaleConflict, mapCaptureSessionToDraft } from './capture-session';
import type { EntityDraft } from './types';

interface PendingConfirmation {
	draftVersion: number;
	key: string;
}

export interface CaptureStore {
	readonly session: CaptureSessionResponse | null;
	readonly draft: EntityDraft | null;
	readonly loading: boolean;
	readonly error: string;
	readonly stale: boolean;
	readonly commit: CaptureCommitResponse | null;
	start(context?: CreateCaptureSessionRequest): Promise<CaptureSessionResponse>;
	submitTurn(input: SubmitCaptureTurnRequest): Promise<CaptureSessionResponse>;
	correctField(input: CorrectCaptureFieldRequest): Promise<CaptureSessionResponse | null>;
	confirm(): Promise<CaptureCommitResponse | null>;
	reload(): Promise<CaptureSessionResponse | null>;
	cancel(): Promise<CaptureSessionResponse | null>;
	clearError(): void;
	reset(): void;
}

/**
 * Reactive capture session state on top of the real backend API.
 * Never commits without an explicit confirm() call; retries reuse the same
 * idempotencyKey for the same draftVersion.
 */
export function createCaptureStore(client: ApiClient): CaptureStore {
	let session = $state<CaptureSessionResponse | null>(null);
	let draft = $state<EntityDraft | null>(null);
	let loading = $state(false);
	let error = $state('');
	let stale = $state(false);
	let commit = $state<CaptureCommitResponse | null>(null);
	let pendingConfirmation: PendingConfirmation | null = null;
	let turnSeq = 0;

	function setSession(next: CaptureSessionResponse | null): void {
		session = next;
		draft = mapCaptureSessionToDraft(next);
	}

	async function start(context: CreateCaptureSessionRequest = { screen: 'voice' }) {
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

	async function submitTurn(input: SubmitCaptureTurnRequest) {
		if (!session) await start();
		const sessionId = session?.sessionId;
		if (!sessionId) throw new Error('Capture session was not created');
		if (!input.clientTurnId) {
			turnSeq += 1;
			input = { ...input, clientTurnId: `turn-${Date.now()}-${turnSeq}` };
		}
		loading = true;
		try {
			const next = await client.submitCaptureTurn(sessionId, input);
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

	async function confirm() {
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
		loading = true;
		error = '';
		try {
			const result = await client.confirmCapture(current.sessionId, body);
			commit = result;
			pendingConfirmation = null;
			stale = false;
			return result;
		} catch (cause) {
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
		loading = true;
		try {
			const next = await client.cancelCapture(session.sessionId);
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
		commit = null;
		pendingConfirmation = null;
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
		get commit() {
			return commit;
		},
		start,
		submitTurn,
		correctField,
		confirm,
		reload,
		cancel,
		clearError,
		reset,
	};
}
