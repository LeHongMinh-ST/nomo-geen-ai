export interface NotificationTabOption {
	value: string;
	label: string;
	count?: number;
}

export interface MorningDigestItem {
	id: string;
	title: string;
	detail?: string;
	timeLabel: string;
	icon?: string;
	tone?: 'safe' | 'warn' | 'danger' | 'info';
}

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';
