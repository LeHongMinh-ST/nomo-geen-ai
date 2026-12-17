import type { SelectOption } from '#lib/components';
import type { IconName } from '#lib/icons/paths';

export type ProductionDomain = 'crop' | 'herd' | 'pond';

export type StartChoiceValue = 'use_now' | 'declare_farm';

export type GpsState = 'idle' | 'requesting' | 'granted' | 'denied' | 'error' | 'unsupported';

export interface ProductionTypeOption {
	value: string;
	label: string;
	description?: string;
	icon?: IconName;
	domains: readonly ProductionDomain[];
}

export interface SpeciesOption extends SelectOption {
	domain: ProductionDomain;
}

export interface CropDetailValue {
	area: number | null;
	areaUnit: string;
	plantCount: number | null;
	startDate: string;
	stage: string;
	note: string;
}

export interface HerdDetailValue {
	purpose: string;
	headCount: number | null;
	startDate: string;
	ageDays: number | null;
	vaccinated: boolean;
	vaccineNote: string;
}

export interface PondDetailValue {
	pondType: string;
	area: number | null;
	areaUnit: string;
	depthM: number | null;
	aerated: boolean;
	stockingSpecies: string;
	stockingDate: string;
	stockingCount: number | null;
	fingerlingSize: string;
}

export type DetailErrors = Record<string, string | undefined>;

export interface ProductionUnitDraft {
	id: string;
	domain: ProductionDomain;
	speciesId: string;
	label: string;
	crop?: CropDetailValue;
	herd?: HerdDetailValue;
	pond?: PondDetailValue;
}

export interface CompleteTaskItem {
	id: string;
	label: string;
	timeLabel: string;
	icon?: IconName;
}

export interface CompleteSummaryItem {
	label: string;
	value: string;
}

export interface OnboardingCarouselSlide {
	id?: string;
	title: string;
	description: string;
	cta?: string;
}
