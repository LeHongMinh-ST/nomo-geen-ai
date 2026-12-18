import type {
	AdvisoryConversation,
	ApiClient,
	AssistantModality,
	SendAssistantMessageRequest,
} from '#lib/kernel/api';
import { apiErrorMessage } from '#lib/kernel/api';
import { isNavigatorOnline } from '#lib/offline';
import {
	type AssistantTurn,
	turnFromAssistantResponse,
	turnsFromConversation,
} from './assistant-conversation';

const OFFLINE_MESSAGE = 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.';

interface Attempt {
	text: string;
	modality: AssistantModality;
	clientMessageId?: string;
}

export interface AiCenterControllerOptions {
	isOnline?: () => boolean;
}

export interface AiCenterController {
	readonly conversationId: string | null;
	readonly turns: AssistantTurn[];
	readonly sending: boolean;
	readonly error: string;
	readonly history: AdvisoryConversation[];
	readonly historyLoading: boolean;
	readonly historyError: string;
	readonly conversationLoading: boolean;
	readonly conversationError: string;
	sendMessage(text: string, modality?: AssistantModality): Promise<AssistantTurn | null>;
	chooseClarification(option: { value: string; label: string }): Promise<AssistantTurn | null>;
	retryLast(): Promise<AssistantTurn | null>;
	loadHistory(): Promise<void>;
	openConversation(id: string): Promise<boolean>;
	startNewConversation(): void;
	clearCaptureSession(): void;
	dispose(): void;
}

function createClientMessageId(): string {
	const random =
		typeof globalThis.crypto?.randomUUID === 'function'
			? globalThis.crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
	return `assistant-${random}`;
}

/**
 * Conversation state for the unified /ai screen on top of the real Assistant
 * API. Keeps one conversationId across turns, forwards the open capture
 * session for CLARIFY/PROPOSAL continuations, and retries with the same
 * clientMessageId when a conversation already exists.
 */
export function createAiCenterController(
	client: ApiClient,
	options: AiCenterControllerOptions = {},
): AiCenterController {
	const isOnline = options.isOnline ?? isNavigatorOnline;
	let conversationId = $state<string | null>(null);
	let turns = $state<AssistantTurn[]>([]);
	let sending = $state(false);
	let error = $state('');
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

	async function dispatch(
		text: string,
		modality: AssistantModality,
		replay?: Attempt,
	): Promise<AssistantTurn | null> {
		const value = text.trim();
		if (!value || sending || disposed) return null;
		sending = true;
		error = '';
		const requestId = ++sendSeq;
		const priorTurns = turns;
		turns = [...turns, { id: `pending-${requestId}`, role: 'user', text: value, modality }];
		if (!isOnline()) {
			turns = priorTurns;
			error = OFFLINE_MESSAGE;
			lastAttempt = { text: value, modality };
			sending = false;
			return null;
		}
		const clientMessageId = conversationId
			? (replay?.clientMessageId ?? createClientMessageId())
			: undefined;
		const body: SendAssistantMessageRequest = {
			text: value,
			modality,
			screenContext: { screen: 'ai' },
			...(conversationId ? { conversationId } : {}),
			...(clientMessageId ? { clientMessageId } : {}),
			...(activeCaptureSessionId ? { captureSessionId: activeCaptureSessionId } : {}),
		};
		try {
			const response = await client.sendAssistantMessage(body);
			if (disposed || requestId !== sendSeq) return null;
			conversationId = response.conversationId;
			activeCaptureSessionId = response.captureSessionId ?? null;
			const userTurn: AssistantTurn = {
				id: `user-${response.messageId ?? requestId}`,
				role: 'user',
				text: value,
				modality,
			};
			const assistantTurn = turnFromAssistantResponse(response, value);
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
		return dispatch(option.label || option.value, 'CHIP');
	}

	async function retryLast(): Promise<AssistantTurn | null> {
		if (!lastAttempt) return null;
		const attempt = lastAttempt;
		return dispatch(attempt.text, attempt.modality, attempt);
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
		try {
			const detail = await client.getAdvisoryConversation(id);
			if (disposed || requestId !== openSeq) return false;
			conversationId = detail.conversation.id;
			turns = turnsFromConversation(detail);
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
		conversationId = null;
		turns = [];
		sending = false;
		error = '';
		lastAttempt = null;
		activeCaptureSessionId = null;
		conversationError = '';
		conversationLoading = false;
	}

	function clearCaptureSession(): void {
		activeCaptureSessionId = null;
	}

	function dispose(): void {
		disposed = true;
		sendSeq += 1;
		openSeq += 1;
	}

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
		loadHistory,
		openConversation,
		startNewConversation,
		clearCaptureSession,
		dispose,
	};
}
