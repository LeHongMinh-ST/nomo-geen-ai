import type { IconName, NavIconName } from '#lib/icons/paths';

export type NavValue = NavIconName | 'ai';

export interface SegmentItem {
	value: string;
	label: string;
}

export type TimelineTone = 'done' | 'warn' | 'brand' | 'pending';

export interface TimelineItem {
	date: string;
	title: string;
	description?: string;
	icon: IconName;
	tone?: TimelineTone;
}

export type VerdictTone = 'safe' | 'warn' | 'danger';
export type VerdictLevel = 'A' | 'B' | 'C';
export type VerdictCriterionState = 'pass' | 'warn' | 'fail';

export interface VerdictCriterion {
	state: VerdictCriterionState;
	text: string;
}

export type BannerTone = 'info' | 'safe' | 'warn' | 'danger';

export interface SelectOption {
	value: string;
	label: string;
	description?: string;
	disabled?: boolean;
	icon?: IconName;
}

export interface UnitOption {
	value: string;
	label: string;
	factorToBase?: number;
}

export interface ActionSheetItem {
	value: string;
	label: string;
	description?: string;
	icon?: IconName;
	tone?: 'default' | 'safe' | 'warn' | 'danger' | 'info';
	disabled?: boolean;
}

export interface WizardStep {
	value: string;
	label: string;
	description?: string;
	optional?: boolean;
}

export interface ProgressStep {
	label: string;
	description?: string;
	status?: 'done' | 'active' | 'pending';
}

export interface AccordionItem {
	id: string;
	title: string;
	content: string;
}

export interface ChartPoint {
	label?: string;
	value: number;
}

export interface ChartBar {
	label: string;
	value: number;
	tone?: 'green' | 'blue' | 'orange' | 'red' | 'mint';
}
