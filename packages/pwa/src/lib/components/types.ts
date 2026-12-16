import type { IconName } from '#lib/icons/paths';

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
export type VerdictCriterionState = 'pass' | 'warn' | 'fail';

export interface VerdictCriterion {
	state: VerdictCriterionState;
	text: string;
}
