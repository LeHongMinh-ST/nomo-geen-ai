import type { ButtonVariant } from '#lib/components/button-styles';
import type { IconName } from '#lib/icons/paths';

export interface AiSourceItem {
	title: string;
	subtitle?: string;
	url?: string;
}

export interface AiAnswerData {
	question?: string;
	conclusion: string;
	details?: string[];
	sources?: AiSourceItem[];
	confidence?: number;
	imageUrl?: string;
	imageAlt?: string;
	disclaimer?: string;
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
