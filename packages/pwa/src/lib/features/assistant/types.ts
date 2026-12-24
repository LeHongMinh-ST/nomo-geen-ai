import type { ButtonVariant } from '#lib/components/button-styles';
import type { IconName } from '#lib/icons/paths';
import type { AdvisoryAnswerKind, QuotaState } from '#lib/kernel/api';

export type { AdvisoryAnswerKind };

export interface AiSourceItem {
	title: string;
	subtitle?: string;
	url?: string;
	source?: string;
	chunkId?: string;
	version?: number;
	knowledgeItemId?: string;
}

export interface AiAnswerData {
	question?: string;
	answerKind?: AdvisoryAnswerKind;
	conclusion: string;
	details?: string[];
	sources?: AiSourceItem[];
	confidence?: number;
	imageUrl?: string;
	imageAlt?: string;
	disclaimer?: string;
	quota?: QuotaState;
}

export interface AiAction {
	label: string;
	icon?: IconName;
	variant?: ButtonVariant;
	onclick: () => void;
}

export interface SuggestedQuestion {
	value: string;
	label: string;
}

export interface ChatHistoryItem {
	id: string;
	title: string;
	preview?: string;
	timestamp?: string;
	contextLabel?: string;
}
