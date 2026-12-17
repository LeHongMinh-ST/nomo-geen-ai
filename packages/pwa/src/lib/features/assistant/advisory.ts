import type {
	AdvisoryConversationDetail,
	AdvisoryConversationMessage,
	AskAdvisoryQuestionResponse,
} from '#lib/kernel/api';
import { advisoryCopy } from './constants';
import type { AdvisoryAnswerKind, AiAnswerData, AiSourceItem } from './types';

const ANSWER_KINDS: readonly AdvisoryAnswerKind[] = ['GROUNDED', 'FALLBACK', 'ESCALATE', 'REFUSED'];

function asRecord(value: unknown): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

export function parseAnswerKind(value: unknown): AdvisoryAnswerKind | undefined {
	return typeof value === 'string' && (ANSWER_KINDS as readonly string[]).includes(value)
		? (value as AdvisoryAnswerKind)
		: undefined;
}

/** Split the stored answer text (`conclusion` + bullet steps) into card fields. */
export function parseAnswerText(text: string): { conclusion: string; details: string[] } {
	const lines = text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	const conclusion = lines[0] ?? '';
	const details = lines.slice(1).map((line) => line.replace(/^[•\-*]\s*/, ''));
	return { conclusion, details };
}

/** Map backend citations (including `chunkId`) to source list items. */
export function mapAdvisoryCitations(raw: unknown): AiSourceItem[] {
	if (!Array.isArray(raw)) return [];
	const sources: AiSourceItem[] = [];
	for (const entry of raw) {
		const record = asRecord(entry);
		if (!record || typeof record.title !== 'string' || !record.title.trim()) continue;
		const chunkId =
			typeof record.chunkId === 'string' && record.chunkId.trim() ? record.chunkId : undefined;
		const version = typeof record.version === 'number' ? record.version : undefined;
		const knowledgeItemId =
			typeof record.knowledgeItemId === 'string' ? record.knowledgeItemId : undefined;
		sources.push({
			title: record.title,
			...(version !== undefined ? { subtitle: `Phiên bản ${version}`, version } : {}),
			...(chunkId ? { chunkId } : {}),
			...(knowledgeItemId ? { knowledgeItemId } : {}),
		});
	}
	return sources;
}

export function toAiAnswerData(
	response: AskAdvisoryQuestionResponse,
	question?: string,
): AiAnswerData {
	const kind = parseAnswerKind(response.answer.answerKind);
	const { conclusion, details } = parseAnswerText(response.answer.text);
	const sources = mapAdvisoryCitations(response.answer.citations);
	return {
		...(question ? { question } : {}),
		...(kind ? { answerKind: kind } : {}),
		conclusion,
		...(kind === 'GROUNDED' && details.length ? { details } : {}),
		...(sources.length ? { sources } : {}),
		...(kind ? { disclaimer: advisoryCopy.disclaimers[kind] } : {}),
	};
}

export function messageAnswerKind(
	message: AdvisoryConversationMessage,
): AdvisoryAnswerKind | undefined {
	const metadata = asRecord(message.metadata);
	return parseAnswerKind(metadata?.answerKind);
}

export function toConversationAnswerData(
	message: AdvisoryConversationMessage,
	question?: string,
): AiAnswerData {
	const kind = messageAnswerKind(message);
	const { conclusion, details } = parseAnswerText(message.content);
	const sources = mapAdvisoryCitations(message.citations);
	return {
		...(question ? { question } : {}),
		...(kind ? { answerKind: kind } : {}),
		conclusion,
		...(kind === 'GROUNDED' && details.length ? { details } : {}),
		...(sources.length ? { sources } : {}),
		...(kind ? { disclaimer: advisoryCopy.disclaimers[kind] } : {}),
	};
}

export function answerSpeechText(answer: AiAnswerData): string {
	return [answer.conclusion, ...(answer.details ?? [])].filter(Boolean).join('. ');
}

export function formatConversationTime(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function conversationTitle(detail: AdvisoryConversationDetail): string {
	const question = detail.messages.find((message) => message.role === 'USER')?.content.trim();
	return (
		question ||
		`${advisoryCopy.history.conversationFallbackTitle} ${formatConversationTime(
			detail.conversation.updatedAt,
		)}`.trim()
	);
}

export function conversationPreview(detail: AdvisoryConversationDetail): string | undefined {
	const assistant = [...detail.messages].reverse().find((message) => message.role === 'ASSISTANT');
	if (!assistant) return undefined;
	const preview = parseAnswerText(assistant.content).conclusion;
	return preview || undefined;
}
