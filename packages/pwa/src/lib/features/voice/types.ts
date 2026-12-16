import type { IconName } from '#lib/icons/paths';

export type SetupStepId = 'location' | 'production' | 'area' | 'care';

export interface ProfileEntity {
	label: string;
	icon: IconName;
}

export interface ProfileLocation {
	place: string;
	city: string;
}

export interface ProfileAnimal {
	name: string;
	label: string;
	count?: number;
	detail: string;
}

export interface ProfilePond {
	name: string;
	detail: string;
}

export interface SetupProfile {
	location: ProfileLocation;
	areaLabel: string;
	crops: string[];
	animals: ProfileAnimal[];
	ponds: ProfilePond[];
}

export interface ParsedProduction {
	crops: string[];
	animals: ProfileAnimal[];
	ponds: ProfilePond[];
	chips: ProfileEntity[];
}

export interface SetupChatItem {
	id: string;
	role: 'assistant' | 'user' | 'recorded';
	text: string;
	recorded?: ProfileEntity[];
}

export interface AiAnswer {
	question: string;
	conclusion: string;
	details: string[];
	disclaimer?: string;
}
