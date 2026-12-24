import {
	type AiAnswerData,
	type AiSourceItem,
	answerDisclaimer,
	type ChatHistoryItem,
	formatConversationTime,
	mapAdvisoryCitations,
	parseAnswerKind,
	parseAnswerText,
	parseQuotaState,
	toConversationAnswerData,
} from '#lib/features/assistant';
import type {
	AdvisoryConversation,
	AdvisoryConversationDetail,
	AdvisoryConversationMessage,
	AssistantAnswer,
	AssistantAnswerKind,
	AssistantClarificationOption,
	AssistantKind,
	AssistantResponse,
	AssistantUnderstanding,
	DiagnosisCaseResponse,
} from '#lib/kernel/api';
import { aiCenterCopy } from './ai-center-constants';
import { type DiagnosisTurnState, diagnosisTurnFromCase } from './diagnosis-in-conversation';

export interface AssistantTurn {
	id: string;
	role: 'user' | 'assistant';
	text: string;
	modality?: string;
	kind?: AssistantKind;
	answer?: AiAnswerData;
	readAnswer?: AiAnswerData;
	clarification?: { question: string; options: AssistantClarificationOption[] };
	captureSessionId?: string;
	draftVersion?: number;
	blockedReason?: string;
	answerId?: string;
	understanding?: AssistantUnderstanding;
	diagnosis?: DiagnosisTurnState;
	/** Ảnh vừa chụp trên máy này; hội thoại mở lại thì tải ảnh từ máy chủ. */
	photo?: Blob;
	createdAt?: string;
	/** Câu trả lời đang được viết, còn dài thêm. */
	partial?: boolean;
}

/** Phần câu trả lời đã qua kiểm tra trong lúc AI còn đang viết tiếp. */
export function partialAnswerTurn(id: string, text: string, question: string): AssistantTurn {
	return {
		id,
		role: 'assistant',
		kind: 'ANSWER',
		text,
		answer: answerDataFromParts(text, 'GROUNDED', [], question),
		partial: true,
	};
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

export function parseAssistantKind(value: unknown): AssistantKind | undefined {
	return value === 'ANSWER' || value === 'CLARIFY' || value === 'PROPOSAL' || value === 'BLOCKED'
		? value
		: undefined;
}

/**
 * Map Assistant citations: approved knowledge chunks keep title/chunkId, while
 * safety evidence refs (`{ source, type, id }`) render as factual provenance.
 */
export function mapAssistantCitations(raw: unknown): AiSourceItem[] {
	const sources = mapAdvisoryCitations(raw);
	if (!Array.isArray(raw)) return sources;
	for (const entry of raw) {
		const record = asRecord(entry);
		if (!record) continue;
		if (typeof record.title === 'string' && record.title.trim()) continue;
		const type = typeof record.type === 'string' ? record.type.trim() : '';
		const source = typeof record.source === 'string' ? record.source.trim() : '';
		if (!type && !source) continue;
		const id = typeof record.id === 'string' ? record.id : undefined;
		sources.push({
			title: aiCenterCopy.citations.source(type || source).trim(),
			...(id ? { subtitle: aiCenterCopy.history.conversationLabel(id) } : {}),
		});
	}
	return sources;
}

function answerDataFromParts(
	text: string,
	answerKind: AssistantAnswerKind,
	citations: unknown,
	question?: string,
	quota?: AiAnswerData['quota'],
): AiAnswerData {
	const { conclusion, details } = parseAnswerText(text);
	const sources = mapAssistantCitations(citations);
	const disclaimer =
		answerKind === 'GROUNDED' && sources.length === 0
			? undefined
			: answerDisclaimer(answerKind, sources);
	return {
		...(question ? { question } : {}),
		answerKind,
		conclusion,
		...(answerKind === 'GROUNDED' && details.length ? { details } : {}),
		...(sources.length ? { sources } : {}),
		...(quota ? { quota } : disclaimer ? { disclaimer } : {}),
	};
}

export function answerDataFromAssistant(answer: AssistantAnswer, question?: string): AiAnswerData {
	const kind = parseAnswerKind(answer.answerKind) ?? 'FALLBACK';
	return answerDataFromParts(
		answer.text,
		kind,
		answer.citations,
		question,
		parseQuotaState(answer.quota),
	);
}

export function turnFromAssistantResponse(
	response: AssistantResponse,
	question?: string,
): AssistantTurn {
	const blockedFallback = response.blockedReason
		? (aiCenterCopy.blocked.reasons[response.blockedReason] ?? aiCenterCopy.blocked.fallback)
		: aiCenterCopy.blocked.fallback;
	const text =
		response.answer?.text ??
		response.clarification?.question ??
		(response.kind === 'BLOCKED' ? blockedFallback : '');
	return {
		id: response.messageId ?? `assistant-${Math.random().toString(36).slice(2, 10)}`,
		role: 'assistant',
		text,
		kind: response.kind,
		...(response.answer ? { answer: answerDataFromAssistant(response.answer, question) } : {}),
		...(response.readAnswer
			? { readAnswer: answerDataFromAssistant(response.readAnswer, question) }
			: {}),
		...(response.understanding ? { understanding: response.understanding } : {}),
		...(response.clarification
			? {
					clarification: {
						question: response.clarification.question,
						options: response.clarification.options.map((option) => ({
							value: option.value,
							label: option.label,
						})),
					},
				}
			: {}),
		...(response.captureSessionId ? { captureSessionId: response.captureSessionId } : {}),
		...(response.draftVersion !== undefined ? { draftVersion: response.draftVersion } : {}),
		...(response.blockedReason ? { blockedReason: response.blockedReason } : {}),
		...(response.answerId ? { answerId: response.answerId } : {}),
	};
}

function clarificationFrom(value: unknown): AssistantTurn['clarification'] | undefined {
	const record = asRecord(value);
	if (!record || typeof record.question !== 'string') return undefined;
	const options = Array.isArray(record.options)
		? record.options
				.map((option) => asRecord(option))
				.filter((option): option is Record<string, unknown> => option !== null)
				.map((option) => ({
					value: typeof option.value === 'string' ? option.value : String(option.label ?? ''),
					label: typeof option.label === 'string' ? option.label : String(option.value ?? ''),
				}))
				.filter((option) => option.label.trim().length > 0)
		: [];
	return { question: record.question, options };
}

function storedAnswerData(
	stored: Record<string, unknown>,
	message: AdvisoryConversationMessage,
	question?: string,
): AiAnswerData | undefined {
	const answer = asRecord(stored.answer);
	const rawText =
		typeof answer?.text === 'string'
			? answer.text
			: typeof stored.text === 'string'
				? stored.text
				: message.content;
	if (!rawText?.trim()) return undefined;
	const kind =
		parseAnswerKind(answer?.answerKind) ??
		parseAnswerKind(asRecord(message.metadata)?.answerKind) ??
		'FALLBACK';
	const citations = Array.isArray(answer?.citations) ? answer.citations : message.citations;
	return answerDataFromParts(rawText, kind, citations, question, parseQuotaState(answer?.quota));
}

function parseUnderstanding(value: unknown): AssistantUnderstanding | undefined {
	const record = asRecord(value);
	if (
		!record ||
		typeof record.heard !== 'string' ||
		typeof record.understood !== 'string' ||
		!Array.isArray(record.corrections)
	) {
		return undefined;
	}
	const corrections = record.corrections
		.map((entry) => asRecord(entry))
		.filter((entry): entry is Record<string, unknown> => entry !== null)
		.map((entry) => ({
			from: typeof entry.from === 'string' ? entry.from : '',
			to: typeof entry.to === 'string' ? entry.to : '',
		}))
		.filter((entry) => entry.from && entry.to);
	const unitRecord = asRecord(record.unit);
	const unit: AssistantUnderstanding['unit'] =
		unitRecord &&
		typeof unitRecord.label === 'string' &&
		(unitRecord.source === 'TEXT' || unitRecord.source === 'CONTEXT')
			? {
					label: unitRecord.label,
					source: unitRecord.source === 'TEXT' ? 'TEXT' : 'CONTEXT',
				}
			: undefined;
	return {
		heard: record.heard,
		understood: record.understood,
		corrections,
		...(unit ? { unit } : {}),
	};
}

function storedTurn(
	message: AdvisoryConversationMessage,
	question: string | undefined,
	metadata: Record<string, unknown> | null,
	stored: Record<string, unknown>,
	kind: AssistantKind,
): AssistantTurn {
	const answer = storedAnswerData(stored, message, question);
	const readAnswerRecord = asRecord(stored.readAnswer);
	const readAnswer = readAnswerRecord
		? answerDataFromParts(
				String(readAnswerRecord.text ?? ''),
				parseAnswerKind(readAnswerRecord.answerKind) ?? 'FALLBACK',
				readAnswerRecord.citations,
				question,
				parseQuotaState(readAnswerRecord.quota),
			)
		: undefined;
	const understanding = parseUnderstanding(stored.understanding);
	const clarification = clarificationFrom(stored.clarification);
	const text =
		typeof asRecord(stored.answer)?.text === 'string'
			? (asRecord(stored.answer)?.text as string)
			: typeof asRecord(stored.clarification)?.question === 'string'
				? (asRecord(stored.clarification)?.question as string)
				: message.content;
	const captureSessionId =
		typeof stored.captureSessionId === 'string' ? stored.captureSessionId : undefined;
	const draftVersion = typeof stored.draftVersion === 'number' ? stored.draftVersion : undefined;
	const blockedReason =
		typeof stored.blockedReason === 'string'
			? stored.blockedReason
			: typeof metadata?.blockedReason === 'string'
				? metadata.blockedReason
				: undefined;
	const answerId =
		(typeof stored.answerId === 'string' ? stored.answerId : undefined) ??
		message.answerLogId ??
		undefined;
	return {
		id: message.id,
		role: 'assistant',
		text,
		kind,
		...(answer ? { answer } : {}),
		...(readAnswer ? { readAnswer } : {}),
		...(understanding ? { understanding } : {}),
		...(clarification ? { clarification } : {}),
		...(captureSessionId ? { captureSessionId } : {}),
		...(draftVersion !== undefined ? { draftVersion } : {}),
		...(blockedReason ? { blockedReason } : {}),
		...(answerId ? { answerId } : {}),
		createdAt: message.createdAt,
	};
}

export function turnsFromConversation(detail: AdvisoryConversationDetail): AssistantTurn[] {
	const turns: AssistantTurn[] = [];
	let lastQuestion: string | undefined;
	for (const message of detail.messages) {
		if (message.role === 'USER') {
			lastQuestion = message.content;
			turns.push({
				id: message.id,
				role: 'user',
				text: message.content,
				modality: message.modality,
				createdAt: message.createdAt,
			});
			continue;
		}
		if (message.role !== 'ASSISTANT') continue;
		const metadata = asRecord(message.metadata);
		const stored = asRecord(metadata?.assistantResponse);
		const storedKind = parseAssistantKind(stored?.kind);
		if (stored && storedKind) {
			const assistantTurn = storedTurn(message, lastQuestion, metadata, stored, storedKind);
			turns.push(assistantTurn);
			if (assistantTurn.understanding) attachUnderstanding(turns, assistantTurn.understanding);
			continue;
		}
		const kind = parseAssistantKind(metadata?.kind) ?? 'ANSWER';
		const data = toConversationAnswerData(message, lastQuestion);
		const clarification = clarificationFrom(metadata?.clarification);
		const blockedReason =
			typeof metadata?.blockedReason === 'string' ? metadata.blockedReason : undefined;
		turns.push({
			id: message.id,
			role: 'assistant',
			text: message.content,
			kind,
			...(kind === 'ANSWER' || kind === 'BLOCKED' || kind === 'PROPOSAL' ? { answer: data } : {}),
			...(clarification ? { clarification } : {}),
			...(blockedReason ? { blockedReason } : {}),
			...(message.answerLogId ? { answerId: message.answerLogId } : {}),
			createdAt: message.createdAt,
		});
	}
	return turns;
}

function attachUnderstanding(turns: AssistantTurn[], understanding: AssistantUnderstanding): void {
	for (let index = turns.length - 1; index >= 0; index -= 1) {
		const turn = turns[index];
		if (turn?.role === 'user') {
			turn.understanding = understanding;
			return;
		}
	}
}

export function historyItemFromConversation(conversation: AdvisoryConversation): ChatHistoryItem {
	const timestamp = formatConversationTime(conversation.updatedAt);
	return {
		id: conversation.id,
		title: `${aiCenterCopy.history.conversationFallbackTitle} ${timestamp}`.trim(),
		timestamp,
		contextLabel:
			conversation.status === 'CLOSED'
				? aiCenterCopy.history.closedLabel
				: aiCenterCopy.history.activeLabel,
	};
}

/**
 * Merge persisted DiagnosisCases of a conversation into its stored turns so a
 * reload/history open shows the photo results next to the chat messages.
 */
export function mergeDiagnosisCasesIntoTurns(
	turns: AssistantTurn[],
	cases: DiagnosisCaseResponse[],
	conversationId: string,
): AssistantTurn[] {
	const diagnosisTurns: AssistantTurn[] = cases
		.filter((diagnosisCase) => diagnosisCase.originConversationId === conversationId)
		.map((diagnosisCase) => ({
			id: `diagnosis-${diagnosisCase.caseId}`,
			role: 'assistant',
			text: '',
			diagnosis: diagnosisTurnFromCase(diagnosisCase),
			createdAt: diagnosisCase.createdAt,
		}));
	if (diagnosisTurns.length === 0) return turns;
	if (turns.some((turn) => !turn.createdAt)) {
		return [...turns, ...diagnosisTurns];
	}
	const annotationOrder = (turn: AssistantTurn): number => (turn.diagnosis ? 1 : 0);
	const timeOf = (value: string | undefined): number => {
		if (!value) return 0;
		const parsed = Date.parse(value);
		return Number.isFinite(parsed) ? parsed : 0;
	};
	return [...turns, ...diagnosisTurns].sort((left, right) => {
		const delta = timeOf(left.createdAt) - timeOf(right.createdAt);
		return delta || annotationOrder(left) - annotationOrder(right);
	});
}

export function blockedDescription(turn: AssistantTurn): string {
	const reason = turn.blockedReason;
	const mapped = reason ? aiCenterCopy.blocked.reasons[reason] : undefined;
	const text = turn.text.trim();
	if (!text || text === reason || /^[A-Z][A-Z0-9_]+$/.test(text)) {
		return mapped ?? aiCenterCopy.blocked.fallback;
	}
	return text;
}

export function blockedReasonLabel(reason?: string): string | undefined {
	if (!reason) return undefined;
	return aiCenterCopy.blocked.reasons[reason];
}
