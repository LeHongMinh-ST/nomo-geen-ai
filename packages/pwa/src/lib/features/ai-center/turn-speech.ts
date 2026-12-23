import { answerSpeechText } from '#lib/features/assistant';
import { speakable } from '#lib/features/capture';
import { diagnosisCopy, diagnosisSpeechText } from '#lib/features/diagnosis';
import { aiCenterCopy } from './ai-center-constants';
import { type AssistantTurn, blockedDescription } from './assistant-conversation';

/** Nội dung đọc thành tiếng của một lượt trợ lý; rỗng khi chưa có gì để đọc. */
export function turnSpeechText(turn: AssistantTurn): string {
	if (turn.role !== 'assistant') return '';
	if (turn.diagnosis) return speakable(diagnosisTurnSpeech(turn.diagnosis));
	const readPart = turn.readAnswer ? speakable(answerSpeechText(turn.readAnswer)) : '';
	const withRead = (main: string) => [readPart, main].filter(Boolean).join(' ');
	if (turn.kind === 'PROPOSAL' && turn.captureSessionId && turn.answer?.conclusion) {
		return withRead(speakable(aiCenterCopy.proposal.spokenPrompt(turn.answer.conclusion)));
	}
	if (turn.kind === 'ANSWER' && turn.answer) {
		return withRead(speakable(answerSpeechText(turn.answer)));
	}
	if (turn.kind === 'CLARIFY') {
		const question = turn.clarification?.question ?? turn.text;
		const labels = (turn.clarification?.options ?? []).map((option) => option.label);
		const listed = labels.some((label) => question.includes(label));
		const asked = speakable(
			labels.length === 0 || listed
				? question
				: `${question} ${aiCenterCopy.clarify.spokenOptions(labels.join(', '))}`,
		);
		const answerPart = turn.answer ? speakable(answerSpeechText(turn.answer)) : '';
		return [readPart, readPart === answerPart ? '' : answerPart, asked].filter(Boolean).join(' ');
	}
	if (turn.kind === 'BLOCKED') return withRead(speakable(blockedDescription(turn)));
	return withRead(speakable(turn.answer?.conclusion || turn.text));
}

function diagnosisTurnSpeech(state: NonNullable<AssistantTurn['diagnosis']>): string {
	switch (state.phase) {
		case 'UPLOADING':
		case 'ANALYZING':
			return '';
		case 'QUEUED':
			return `${diagnosisCopy.offline.waiting}. ${diagnosisCopy.offline.detail}`;
		case 'ERROR':
			return `${diagnosisCopy.failed.title}. ${state.error ?? diagnosisCopy.failed.defaultDetail}`;
		default:
			return state.case ? diagnosisSpeechText(state.case) : '';
	}
}
