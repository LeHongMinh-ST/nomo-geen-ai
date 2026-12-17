export type HouseholdRole = 'owner' | 'member';

export interface HouseholdMember {
	id: string;
	name: string;
	relation: string;
	role: HouseholdRole;
	birthYear?: string;
	sensitiveGroups: string[];
	phoneMasked?: string;
	avatarSrc?: string;
}

export interface MemberFormValue {
	name: string;
	relation: string;
	role: HouseholdRole;
	birthYear: string;
	sensitiveGroups: string[];
}

export interface NotificationPreferences {
	enabled: boolean;
	weather: boolean;
	schedule: boolean;
	safety: boolean;
	community: boolean;
	aiResults: boolean;
}
