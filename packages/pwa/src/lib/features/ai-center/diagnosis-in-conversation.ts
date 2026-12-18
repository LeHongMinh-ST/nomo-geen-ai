import {
	candidateSourceLabel,
	confidencePercent,
	diagnosisCopy,
	failureMessageForCase,
	qualityFlagLabels,
	retakeGuidanceForCase,
	sortedCandidates,
} from '#lib/features/diagnosis';
import type { DiagnosisCandidateApi, DiagnosisCaseResponse } from '#lib/kernel/api';
import type { DiagnosisPhotoPayload, OutboxItem } from '#lib/offline';
import { aiCenterCopy } from './ai-center-constants';
import type { AssistantTurn } from './assistant-conversation';

export type DiagnosisTurnPhase =
	'UPLOADING' | 'ANALYZING' | 'QUEUED' | 'COMPLETED' | 'NEEDS_RETAKE' | 'FAILED' | 'ERROR';

export interface DiagnosisTurnState {
	phase: DiagnosisTurnPhase;
	caseId?: string;
	case?: DiagnosisCaseResponse;
	error?: string;
	errorKind?: 'network' | 'request' | 'provider';
	queued?: boolean;
	outboxId?: number;
	outboxKey?: string;
	retryable?: boolean;
}

export interface DiagnosisTurnView {
	top?: DiagnosisCandidateApi;
	others: DiagnosisCandidateApi[];
	topLabel: string;
	topConfidenceLabel: string;
	topSource: string;
	disclaimer: string;
	retakeGuidance: string;
	retakeFlags: string[];
	failureMessage: string;
}

export function isAiDiagnosisPhotoPayload(payload: unknown): payload is DiagnosisPhotoPayload {
	if (!payload || typeof payload !== 'object' || !('kind' in payload)) return false;
	const record = payload as Record<string, unknown>;
	return record.kind === 'diagnosis_photo' && record.linkConversation === true;
}

export function diagnosisPhaseFromCase(diagnosisCase: DiagnosisCaseResponse): DiagnosisTurnPhase {
	const status = (diagnosisCase.status ?? '').toUpperCase();
	if (status === 'COMPLETED' || status === 'NEEDS_RETAKE' || status === 'FAILED') {
		return status;
	}
	return 'ANALYZING';
}

export function diagnosisTurnFromCase(diagnosisCase: DiagnosisCaseResponse): DiagnosisTurnState {
	const phase = diagnosisPhaseFromCase(diagnosisCase);
	return {
		phase,
		caseId: diagnosisCase.caseId,
		case: diagnosisCase,
		...(phase === 'FAILED'
			? { error: failureMessageForCase(diagnosisCase), errorKind: 'provider' as const }
			: {}),
	};
}

export function diagnosisTurnFromOutboxItem(item: OutboxItem): DiagnosisTurnState {
	const failed = item.status === 'failed';
	return {
		phase: 'QUEUED',
		queued: true,
		retryable: true,
		...(item.id !== undefined ? { outboxId: item.id } : {}),
		outboxKey: item.idempotencyKey,
		...(item.lastError || failed
			? {
					error: item.lastError ?? diagnosisCopy.offline.failed,
					errorKind: 'request' as const,
				}
			: {}),
	};
}

export function diagnosisViewFromTurn(turn: DiagnosisTurnState): DiagnosisTurnView | null {
	const diagnosisCase = turn.case;
	if (!diagnosisCase) return null;
	const candidates = sortedCandidates(diagnosisCase);
	const top = candidates[0];
	return {
		top,
		others: candidates.slice(1),
		topLabel: top?.label || aiCenterCopy.diagnosis.unknownLabel,
		topConfidenceLabel: top
			? aiCenterCopy.diagnosis.confidence(confidencePercent(top.confidence))
			: '',
		topSource: top ? candidateSourceLabel(top) : '',
		disclaimer: diagnosisCase.disclaimer.trim() || aiCenterCopy.diagnosis.disclaimerFallback,
		retakeGuidance: retakeGuidanceForCase(diagnosisCase),
		retakeFlags: qualityFlagLabels(diagnosisCase.quality),
		failureMessage: failureMessageForCase(diagnosisCase),
	};
}

export function caseIdFromOutboxResult(result: unknown): string | undefined {
	if (!result || typeof result !== 'object' || !('caseId' in result)) return undefined;
	const caseId = (result as Record<string, unknown>).caseId;
	return typeof caseId === 'string' && caseId.trim() ? caseId : undefined;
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
