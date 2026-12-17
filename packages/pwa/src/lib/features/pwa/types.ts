export type SyncEntryKind = 'voice' | 'log' | 'image' | 'other';
export type SyncEntryStatus = 'pending' | 'syncing' | 'failed' | 'synced';

export interface SyncQueueEntry {
	id: string;
	title: string;
	subtitle?: string;
	kind?: SyncEntryKind;
	status: SyncEntryStatus;
	error?: string;
	updatedAtLabel?: string;
}
