import { parseQuotaState } from '#lib/features/assistant';
import { isTerminalDiagnosisStatus, shouldPollDiagnosisCase } from '#lib/features/diagnosis';
import type {
	AdvisoryConversation,
	ApiClient,
	AssistantModality,
	DiagnosisCaseResponse,
	SendAssistantMessageRequest,
} from '#lib/kernel/api';
import { ApiError, apiErrorMessage } from '#lib/kernel/api';
import type { DiagnosisPhotoPayload, OutboxEvent, OutboxItem, OutboxService } from '#lib/offline';
import { isNavigatorOnline } from '#lib/offline';
import { aiCenterCopy } from './ai-center-constants';
import {
	type AssistantTurn,
	mergeDiagnosisCasesIntoTurns,
	partialAnswerTurn,
	turnFromAssistantResponse,
	turnsFromConversation,
} from './assistant-conversation';
import {
	caseIdFromOutboxResult,
	type DiagnosisTurnState,
	diagnosisPhaseFromCase,
	diagnosisTurnFromCase,
	diagnosisTurnFromOutboxItem,
	isAiDiagnosisPhotoPayload,
} from './diagnosis-in-conversation';

const OFFLINE_MESSAGE = aiCenterCopy.errors.offline;

interface AssistantChoice {
	value: string;
	label?: string;
}

interface Attempt {
	text: string;
	modality: AssistantModality;
	clientMessageId?: string;
	choice?: AssistantChoice;
}

type DiagnosisPhotoDomain = 'CROP' | 'LIVESTOCK' | 'AQUA';

interface DiagnosisAttempt {
	photoId: string;
	idempotencyKey: string;
	file: Blob;
	filename: string;
	unitId?: string;
	domain?: DiagnosisPhotoDomain;
	originConversationId?: string;
	mediaId?: string;
	caseId?: string;
}

type DiagnosisOutbox = Pick<OutboxService, 'enqueue' | 'subscribe' | 'retry' | 'discard' | 'list'>;

export interface AiCenterControllerOptions {
	/** Crop or herd the user came from; only the opening message is about it. */
	unitId?: string;
	isOnline?: () => boolean;
	pollIntervalMs?: number;
	loadOutbox?: () => Promise<DiagnosisOutbox>;
}

export interface AiCenterController {
	readonly conversationId: string | null;
	readonly turns: AssistantTurn[];
	readonly sending: boolean;
	readonly scanningPhoto: boolean;
	readonly error: string;
	readonly history: AdvisoryConversation[];
	readonly historyLoading: boolean;
	readonly historyError: string;
	readonly conversationLoading: boolean;
	readonly conversationError: string;
	sendMessage(text: string, modality?: AssistantModality): Promise<AssistantTurn | null>;
	chooseClarification(option: { value: string; label: string }): Promise<AssistantTurn | null>;
	retryLast(): Promise<AssistantTurn | null>;
	scanPhoto(input: {
		file: Blob;
		filename?: string;
		unitId?: string;
		domain?: DiagnosisPhotoDomain;
	}): Promise<void>;
	retryDiagnosis(turnId: string): Promise<void>;
	discardQueuedDiagnosis(turnId: string): Promise<void>;
	loadHistory(): Promise<void>;
	openConversation(id: string): Promise<boolean>;
	startNewConversation(): void;
	clearCaptureSession(): void;
	dispose(): void;
}

function createLocalId(prefix: string): string {
	const random =
		typeof globalThis.crypto?.randomUUID === 'function'
			? globalThis.crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
	return `${prefix}-${random}`;
}

function isNetworkFailure(cause: unknown): boolean {
	if (cause instanceof ApiError) {
		return cause.code === 'NETWORK_ERROR' || cause.status === 0;
	}
	return cause instanceof TypeError;
}

/**
 * Conversation state for the unified /voice screen (legacy /ai redirects here)
 * on top of the real Assistant API. Keeps one conversationId across turns, forwards the open capture
 * session for CLARIFY/PROPOSAL continuations, retries with the same
 * clientMessageId when a conversation already exists, and runs photo
 * diagnosis cases inside the same conversation timeline.
 */
export function createAiCenterController(
	client: ApiClient,
	options: AiCenterControllerOptions = {},
): AiCenterController {
	const isOnline = options.isOnline ?? isNavigatorOnline;
	const unitId = options.unitId;
	const pollIntervalMs = options.pollIntervalMs ?? 1000;
	let conversationId = $state<string | null>(null);
	let turns = $state<AssistantTurn[]>([]);
	let sending = $state(false);
	let activeScans = $state(0);
	let error = $state('');
	let scanQueue: Promise<void> = Promise.resolve();
	let history = $state<AdvisoryConversation[]>([]);
	let historyLoading = $state(false);
	let historyError = $state('');
	let conversationLoading = $state(false);
	let conversationError = $state('');
	let activeCaptureSessionId: string | null = null;
	let lastAttempt: Attempt | null = null;
	let sendSeq = 0;
	let openSeq = 0;
	let disposed = false;
	// Fresh boot/reload may restore a queued diagnosis' conversation; "new conversation"
	// clears this so old queued items cannot hijack the blank screen.
	let allowBootConversationRestore = true;

	const diagnosisAttempts = new Map<string, DiagnosisAttempt>();
	const pollTimers = new Map<string, ReturnType<typeof setTimeout>>();
	const pollTokens = new Map<string, number>();
	let outbox: DiagnosisOutbox | null = null;
	let outboxSubscribe: (() => void) | null = null;
	let outboxLoading: Promise<DiagnosisOutbox | null> | null = null;

	async function dispatch(
		text: string,
		modality: AssistantModality,
		replay?: Attempt,
		choice?: AssistantChoice,
	): Promise<AssistantTurn | null> {
		const value = text.trim();
		if (!value || sending || disposed) return null;
		const selectedChoice = choice ?? replay?.choice;
		sending = true;
		error = '';
		const requestId = ++sendSeq;
		const priorTurns = turns;
		const pendingTurn: AssistantTurn = {
			id: `pending-${requestId}`,
			role: 'user',
			text: value,
			modality,
		};
		turns = [...turns, pendingTurn];
		const partialId = `answer-${requestId}`;
		let streamed = false;
		const onPartial = (partial: string): void => {
			if (disposed || requestId !== sendSeq) return;
			streamed = true;
			turns = [...priorTurns, pendingTurn, partialAnswerTurn(partialId, partial, value)];
		};
		if (!isOnline()) {
			turns = priorTurns;
			error = OFFLINE_MESSAGE;
			lastAttempt = {
				text: value,
				modality,
				...(selectedChoice ? { choice: selectedChoice } : {}),
			};
			sending = false;
			return null;
		}
		let clientMessageId: string | undefined;
		try {
			let activeConversationId = conversationId;
			if (!activeConversationId) {
				const conversation = await client.createAdvisoryConversation();
				if (disposed || requestId !== sendSeq) return null;
				activeConversationId = conversation.id;
				conversationId = activeConversationId;
			}
			clientMessageId = replay?.clientMessageId ?? createLocalId('assistant');
			const body: SendAssistantMessageRequest = {
				text: value,
				modality,
				screenContext: { screen: 'ai', ...(turns.length === 0 && unitId ? { unitId } : {}) },
				...(selectedChoice ? { choice: selectedChoice } : {}),
				conversationId: activeConversationId,
				clientMessageId,
				...(activeCaptureSessionId ? { captureSessionId: activeCaptureSessionId } : {}),
			};
			const response = await client.sendAssistantMessage(body, onPartial);
			if (disposed || requestId !== sendSeq) return null;
			conversationId = response.conversationId;
			activeCaptureSessionId = response.captureSessionId ?? null;
			const assistantTurn = {
				...turnFromAssistantResponse(response, value),
				// Giữ nguyên thẻ và giọng đọc đang chạy của phần đã hiện.
				...(streamed ? { id: partialId } : {}),
			};
			const userTurn: AssistantTurn = {
				id: `user-${response.messageId ?? requestId}`,
				role: 'user',
				text: value,
				modality,
				createdAt: new Date().toISOString(),
				...(assistantTurn.understanding ? { understanding: assistantTurn.understanding } : {}),
			};
			turns = [...priorTurns, userTurn, assistantTurn];
			lastAttempt = null;
			return assistantTurn;
		} catch (cause) {
			if (disposed || requestId !== sendSeq) return null;
			turns = priorTurns;
			error = apiErrorMessage(cause);
			lastAttempt = {
				text: value,
				modality,
				...(clientMessageId ? { clientMessageId } : {}),
				...(selectedChoice ? { choice: selectedChoice } : {}),
			};
			return null;
		} finally {
			if (requestId === sendSeq) sending = false;
		}
	}

	async function sendMessage(
		text: string,
		modality: AssistantModality = 'TEXT',
	): Promise<AssistantTurn | null> {
		return dispatch(text, modality);
	}

	async function chooseClarification(option: {
		value: string;
		label: string;
	}): Promise<AssistantTurn | null> {
		return dispatch(option.label || option.value, 'CHIP', undefined, {
			value: option.value,
			label: option.label,
		});
	}

	async function retryLast(): Promise<AssistantTurn | null> {
		if (!lastAttempt) return null;
		const attempt = lastAttempt;
		return dispatch(attempt.text, attempt.modality, attempt);
	}

	function updateDiagnosisTurn(turnId: string, next: DiagnosisTurnState): void {
		let found = false;
		const updated = turns.map((turn) => {
			if (turn.id !== turnId || !turn.diagnosis) return turn;
			found = true;
			return { ...turn, diagnosis: next };
		});
		if (found) turns = updated;
	}

	function stopPolling(turnId: string): void {
		clearTimeout(pollTimers.get(turnId));
		pollTimers.delete(turnId);
		pollTokens.set(turnId, (pollTokens.get(turnId) ?? 0) + 1);
	}

	function stopAllPolling(): void {
		for (const turnId of [...pollTimers.keys()]) stopPolling(turnId);
		pollTokens.clear();
	}

	function applyCaseToTurn(turnId: string, diagnosisCase: DiagnosisCaseResponse): void {
		const attempt = diagnosisAttempts.get(turnId);
		if (attempt) attempt.caseId = diagnosisCase.caseId;
		updateDiagnosisTurn(turnId, {
			...diagnosisTurnFromCase(diagnosisCase),
			...(diagnosisAttempts.has(turnId) && diagnosisCase.errorCode !== 'AI_DAILY_LIMIT'
				? { retryable: true }
				: {}),
		});
		if (isTerminalDiagnosisStatus(diagnosisPhaseFromCase(diagnosisCase))) {
			stopPolling(turnId);
		}
	}

	function startPolling(turnId: string, caseId: string): void {
		stopPolling(turnId);
		const generation = pollTokens.get(turnId) ?? 0;
		const schedule = (): void => {
			stopPollingTimerOnly(turnId);
			const timer = setTimeout(() => {
				pollTimers.delete(turnId);
				void pollOnce();
			}, pollIntervalMs);
			pollTimers.set(turnId, timer);
		};
		const pollOnce = async (): Promise<void> => {
			if (disposed || pollTokens.get(turnId) !== generation) return;
			try {
				const current = await client.getDiagnosisCase(caseId);
				if (disposed || pollTokens.get(turnId) !== generation) return;
				applyCaseToTurn(turnId, current);
				if (shouldPollDiagnosisCase(current.status)) schedule();
			} catch (cause) {
				if (disposed || pollTokens.get(turnId) !== generation) return;
				updateDiagnosisTurn(turnId, {
					phase: 'ERROR',
					caseId,
					error: apiErrorMessage(cause),
					errorKind: isNetworkFailure(cause) ? 'network' : 'request',
					retryable: true,
				});
			}
		};
		void pollOnce();
	}

	function stopPollingTimerOnly(turnId: string): void {
		clearTimeout(pollTimers.get(turnId));
		pollTimers.delete(turnId);
	}

	async function ensureOutbox(): Promise<DiagnosisOutbox | null> {
		if (outbox) return outbox;
		if (!options.loadOutbox) return null;
		if (!outboxLoading) {
			outboxLoading = (async () => {
				try {
					const loaded = await options.loadOutbox?.();
					if (!loaded || disposed) return null;
					outbox = loaded;
					outboxSubscribe = loaded.subscribe(handleOutboxEvent);
					restoreQueuedDiagnosisTurns();
					return loaded;
				} catch {
					return null;
				}
			})();
		}
		return outboxLoading;
	}

	function handleOutboxEvent(event: OutboxEvent): void {
		if (disposed) return;
		if (event.type === 'processed') {
			if (!isAiDiagnosisPhotoPayload(event.item.payload)) return;
			void adoptProcessedOutboxItem(event.item, event.result);
			return;
		}
		syncQueuedDiagnosisTurns();
	}

	function syncQueuedDiagnosisTurns(): void {
		const items = (outbox?.list() ?? []).filter((item) => isAiDiagnosisPhotoPayload(item.payload));
		const byKey = new Map(items.map((item) => [item.idempotencyKey, item]));
		turns = turns.map((turn) => {
			const state = turn.diagnosis;
			if (!state?.queued || !state.outboxKey) return turn;
			const item = byKey.get(state.outboxKey);
			if (!item) return turn;
			const fresh = diagnosisTurnFromOutboxItem(item);
			return { ...turn, diagnosis: { ...fresh, caseId: state.caseId } };
		});
		restoreQueuedDiagnosisTurns();
	}

	function restoreQueuedDiagnosisTurns(): void {
		if (!outbox) return;
		const items = outbox.list().filter((item) => isAiDiagnosisPhotoPayload(item.payload));
		if (!conversationId && allowBootConversationRestore) {
			const owned = items.find(
				(item) => (item.payload as DiagnosisPhotoPayload).originConversationId,
			);
			if (owned) {
				conversationId = (owned.payload as DiagnosisPhotoPayload).originConversationId ?? null;
			}
		}
		for (const item of items) {
			const payload = item.payload as DiagnosisPhotoPayload;
			if (payload.originConversationId && payload.originConversationId !== conversationId) continue;
			if (!payload.originConversationId && conversationId) continue;
			if (turns.some((turn) => turn.diagnosis?.outboxKey === item.idempotencyKey)) continue;
			if (payload.caseId && turns.some((turn) => turn.diagnosis?.caseId === payload.caseId)) {
				continue;
			}
			const turnId = `diagnosis-outbox-${item.idempotencyKey}`;
			if (!diagnosisAttempts.has(turnId)) {
				diagnosisAttempts.set(turnId, {
					photoId: item.clientTurnId,
					idempotencyKey: item.idempotencyKey,
					file: payload.file,
					filename: payload.filename,
					...(payload.unitId ? { unitId: payload.unitId } : {}),
					...(payload.domain ? { domain: payload.domain } : {}),
					...(payload.originConversationId
						? { originConversationId: payload.originConversationId }
						: {}),
					...(payload.mediaId ? { mediaId: payload.mediaId } : {}),
					...(payload.caseId ? { caseId: payload.caseId } : {}),
				});
			}
			turns = [
				...turns,
				{
					id: turnId,
					role: 'assistant',
					text: '',
					photo: payload.file,
					diagnosis: diagnosisTurnFromOutboxItem(item),
					createdAt: new Date(item.createdAt).toISOString(),
				},
			];
		}
	}

	async function adoptProcessedOutboxItem(item: OutboxItem, result: unknown): Promise<void> {
		const payload = item.payload as DiagnosisPhotoPayload;
		const caseId = caseIdFromOutboxResult(result) ?? payload.caseId;
		if (!caseId) return;
		if (
			payload.originConversationId &&
			conversationId &&
			payload.originConversationId !== conversationId
		) {
			return;
		}
		let match = turns.find(
			(turn) =>
				turn.diagnosis?.outboxKey === item.idempotencyKey || turn.diagnosis?.caseId === caseId,
		);
		if (!conversationId && payload.originConversationId) {
			// An item linked to an old conversation must not pull the active screen back to it
			// (e.g. after "new conversation"). Only adopt when its queued turn is on screen.
			if (!match) return;
			conversationId = payload.originConversationId;
		}
		if (!match) {
			const turnId = `diagnosis-outbox-${item.idempotencyKey}`;
			diagnosisAttempts.set(turnId, {
				photoId: item.clientTurnId,
				idempotencyKey: item.idempotencyKey,
				file: payload.file,
				filename: payload.filename,
				...(payload.unitId ? { unitId: payload.unitId } : {}),
				...(payload.domain ? { domain: payload.domain } : {}),
				...(payload.originConversationId
					? { originConversationId: payload.originConversationId }
					: {}),
				...(payload.mediaId ? { mediaId: payload.mediaId } : {}),
				caseId,
			});
			const created: AssistantTurn = {
				id: turnId,
				role: 'assistant',
				text: '',
				photo: payload.file,
				diagnosis: { phase: 'ANALYZING', caseId },
				createdAt: new Date().toISOString(),
			};
			turns = [...turns, created];
			match = created;
		}
		const attempt = diagnosisAttempts.get(match.id);
		if (attempt) {
			attempt.caseId = caseId;
			if (payload.mediaId) attempt.mediaId = payload.mediaId;
		}
		updateDiagnosisTurn(match.id, { phase: 'ANALYZING', caseId });
		startPolling(match.id, caseId);
	}

	async function queueDiagnosisTurn(turnId: string, attempt: DiagnosisAttempt): Promise<void> {
		const outboxService = await ensureOutbox();
		if (!outboxService) {
			updateDiagnosisTurn(turnId, {
				phase: 'ERROR',
				error: OFFLINE_MESSAGE,
				errorKind: 'network',
			});
			return;
		}
		updateDiagnosisTurn(turnId, {
			phase: 'QUEUED',
			queued: true,
			outboxKey: attempt.idempotencyKey,
			retryable: true,
		});
		try {
			const payload: DiagnosisPhotoPayload = {
				kind: 'diagnosis_photo',
				file: attempt.file,
				filename: attempt.filename,
				purpose: 'DIAGNOSIS_PHOTO',
				linkConversation: true,
				...(attempt.mediaId ? { mediaId: attempt.mediaId } : {}),
				...(attempt.caseId ? { caseId: attempt.caseId } : {}),
				...(attempt.unitId ? { unitId: attempt.unitId } : {}),
				...(attempt.domain ? { domain: attempt.domain } : {}),
				...(attempt.originConversationId
					? { originConversationId: attempt.originConversationId }
					: {}),
			};
			const item = await outboxService.enqueue({
				clientTurnId: attempt.photoId,
				idempotencyKey: attempt.idempotencyKey,
				modality: 'image',
				payload,
			});
			if (disposed) return;
			updateDiagnosisTurn(turnId, {
				...diagnosisTurnFromOutboxItem(item),
				queued: true,
			});
		} catch (cause) {
			updateDiagnosisTurn(turnId, {
				phase: 'ERROR',
				error: apiErrorMessage(cause),
				errorKind: 'request',
			});
		}
	}

	async function submitDiagnosisAttempt(turnId: string, attempt: DiagnosisAttempt): Promise<void> {
		updateDiagnosisTurn(turnId, {
			phase: attempt.mediaId ? 'ANALYZING' : 'UPLOADING',
			retryable: true,
			...(attempt.caseId ? { caseId: attempt.caseId } : {}),
		});
		try {
			if (!conversationId && isOnline()) {
				const conversation = await client.createAdvisoryConversation();
				if (disposed) return;
				conversationId = conversation.id;
				attempt.originConversationId = conversation.id;
			}
			let mediaId = attempt.mediaId;
			if (!mediaId) {
				const uploaded = await client.uploadMediaAsset(
					attempt.file,
					attempt.filename,
					'DIAGNOSIS_PHOTO',
				);
				if (disposed) return;
				mediaId = uploaded.mediaId;
				attempt.mediaId = mediaId;
				updateDiagnosisTurn(turnId, {
					phase: 'ANALYZING',
					...(attempt.caseId ? { caseId: attempt.caseId } : {}),
				});
			}
			const created = await client.createDiagnosisCase({
				mediaIds: [mediaId],
				...(attempt.unitId ? { unitId: attempt.unitId } : {}),
				...(attempt.domain ? { domain: attempt.domain } : {}),
				...(attempt.originConversationId
					? { originConversationId: attempt.originConversationId }
					: {}),
				idempotencyKey: attempt.idempotencyKey,
			});
			if (disposed) return;
			attempt.caseId = created.caseId;
			applyCaseToTurn(turnId, created);
			if (shouldPollDiagnosisCase(created.status)) startPolling(turnId, created.caseId);
		} catch (cause) {
			if (disposed) return;
			if (isNetworkFailure(cause)) {
				await queueDiagnosisTurn(turnId, attempt);
				return;
			}
			const errorCode = cause instanceof ApiError ? cause.code : undefined;
			const quotaExceeded = errorCode === 'QUOTA_EXCEEDED';
			const dailyLimit = errorCode === 'AI_DAILY_LIMIT';
			const quota = quotaExceeded ? parseQuotaState((cause as ApiError).details) : undefined;
			updateDiagnosisTurn(turnId, {
				phase: 'ERROR',
				...(quotaExceeded || dailyLimit ? {} : { retryable: true }),
				...(attempt.caseId ? { caseId: attempt.caseId } : {}),
				error: apiErrorMessage(cause),
				errorKind: 'request',
				...(errorCode ? { errorCode } : {}),
				...(quotaExceeded && quota ? { quota } : {}),
			});
		}
	}

	async function runPhotoScan(input: {
		file: Blob;
		filename?: string;
		unitId?: string;
		domain?: DiagnosisPhotoDomain;
	}): Promise<void> {
		if (disposed) return;
		const photoId = createLocalId('photo');
		const idempotencyKey = `key-${photoId}`;
		const turnId = `diagnosis-${photoId}`;
		const attempt: DiagnosisAttempt = {
			photoId,
			idempotencyKey,
			file: input.file,
			filename: input.filename || 'diagnosis-photo.jpg',
			...(input.unitId ? { unitId: input.unitId } : {}),
			...(input.domain ? { domain: input.domain } : {}),
			...(conversationId ? { originConversationId: conversationId } : {}),
		};
		diagnosisAttempts.set(turnId, attempt);
		const diagnosisTurn: AssistantTurn = {
			id: turnId,
			role: 'assistant',
			text: '',
			photo: input.file,
			diagnosis: isOnline()
				? { phase: 'UPLOADING', retryable: true }
				: {
						phase: 'QUEUED',
						queued: true,
						outboxKey: idempotencyKey,
						retryable: true,
					},
			createdAt: new Date().toISOString(),
		};
		turns = [...turns, diagnosisTurn];
		if (!isOnline()) {
			await queueDiagnosisTurn(turnId, attempt);
			return;
		}
		await submitDiagnosisAttempt(turnId, attempt);
	}

	function scanPhoto(input: {
		file: Blob;
		filename?: string;
		unitId?: string;
		domain?: DiagnosisPhotoDomain;
	}): Promise<void> {
		activeScans += 1;
		const task = scanQueue
			.then(
				() => runPhotoScan(input),
				() => runPhotoScan(input),
			)
			.finally(() => {
				activeScans -= 1;
			});
		scanQueue = task.catch(() => undefined);
		return task;
	}

	async function retryDiagnosis(turnId: string): Promise<void> {
		const turn = turns.find((item) => item.id === turnId);
		const state = turn?.diagnosis;
		if (!state || disposed) return;
		if (state.queued && state.outboxId !== undefined) {
			const outboxService = await ensureOutbox();
			await outboxService?.retry(state.outboxId);
			return;
		}
		if (state.phase === 'ERROR' && state.caseId) {
			updateDiagnosisTurn(turnId, {
				phase: 'ANALYZING',
				caseId: state.caseId,
				retryable: true,
			});
			startPolling(turnId, state.caseId);
			return;
		}
		const attempt = diagnosisAttempts.get(turnId);
		if (!attempt) return;
		if (state.phase === 'FAILED') {
			// A failed provider case is final; retry starts a new case with a new key.
			attempt.idempotencyKey = `key-${createLocalId('photo')}`;
			attempt.caseId = undefined;
		}
		await submitDiagnosisAttempt(turnId, attempt);
	}

	async function discardQueuedDiagnosis(turnId: string): Promise<void> {
		const turn = turns.find((item) => item.id === turnId);
		const state = turn?.diagnosis;
		if (!state) return;
		if (state.outboxId !== undefined) {
			const outboxService = await ensureOutbox();
			await outboxService?.discard(state.outboxId);
		}
		diagnosisAttempts.delete(turnId);
		stopPolling(turnId);
		turns = turns.filter((item) => item.id !== turnId);
	}

	async function loadHistory(): Promise<void> {
		if (historyLoading) return;
		historyLoading = true;
		historyError = '';
		try {
			history = await client.listAdvisoryConversations();
		} catch (cause) {
			historyError = apiErrorMessage(cause);
		} finally {
			historyLoading = false;
		}
	}

	async function openConversation(id: string): Promise<boolean> {
		const requestId = ++openSeq;
		sendSeq += 1;
		sending = false;
		error = '';
		lastAttempt = null;
		conversationError = '';
		conversationLoading = true;
		stopAllPolling();
		try {
			const detail = await client.getAdvisoryConversation(id);
			if (disposed || requestId !== openSeq) return false;
			let cases: DiagnosisCaseResponse[] = [];
			try {
				cases = await client.listDiagnosisCases();
			} catch {
				cases = [];
			}
			if (disposed || requestId !== openSeq) return false;
			conversationId = detail.conversation.id;
			const baseTurns = turnsFromConversation(detail);
			turns = mergeDiagnosisCasesIntoTurns(baseTurns, cases, detail.conversation.id);
			for (const diagnosisCase of cases) {
				if (
					diagnosisCase.originConversationId === detail.conversation.id &&
					shouldPollDiagnosisCase(diagnosisCase.status)
				) {
					startPolling(`diagnosis-${diagnosisCase.caseId}`, diagnosisCase.caseId);
				}
			}
			restoreQueuedDiagnosisTurns();
			const lastAssistant = [...turns].reverse().find((turn) => turn.role === 'assistant');
			activeCaptureSessionId = lastAssistant?.captureSessionId ?? null;
			return true;
		} catch (cause) {
			if (disposed || requestId !== openSeq) return false;
			conversationError = apiErrorMessage(cause);
			return false;
		} finally {
			if (requestId === openSeq) conversationLoading = false;
		}
	}

	function startNewConversation(): void {
		sendSeq += 1;
		openSeq += 1;
		allowBootConversationRestore = false;
		conversationId = null;
		turns = [];
		sending = false;
		error = '';
		lastAttempt = null;
		activeCaptureSessionId = null;
		conversationError = '';
		conversationLoading = false;
		stopAllPolling();
		diagnosisAttempts.clear();
	}

	function clearCaptureSession(): void {
		activeCaptureSessionId = null;
	}

	function dispose(): void {
		disposed = true;
		sendSeq += 1;
		openSeq += 1;
		stopAllPolling();
		outboxSubscribe?.();
		outboxSubscribe = null;
		outboxLoading = null;
	}

	void ensureOutbox();

	return {
		get conversationId() {
			return conversationId;
		},
		get turns() {
			return turns;
		},
		get sending() {
			return sending;
		},
		get scanningPhoto() {
			return activeScans > 0;
		},
		get error() {
			return error;
		},
		get history() {
			return history;
		},
		get historyLoading() {
			return historyLoading;
		},
		get historyError() {
			return historyError;
		},
		get conversationLoading() {
			return conversationLoading;
		},
		get conversationError() {
			return conversationError;
		},
		sendMessage,
		chooseClarification,
		retryLast,
		scanPhoto,
		retryDiagnosis,
		discardQueuedDiagnosis,
		loadHistory,
		openConversation,
		startNewConversation,
		clearCaptureSession,
		dispose,
	};
}
