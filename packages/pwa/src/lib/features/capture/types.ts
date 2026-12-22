import type { IconName } from '#lib/icons/paths';

export type ProvenanceSource =
	| 'user_voice'
	| 'user_chip'
	| 'user_text'
	| 'photo_ocr'
	| 'context'
	| 'default'
	| 'user_skip'
	| 'gps';

export type ProvenanceStatus =
	'auto' | 'approx' | 'confirmed' | 'deferred' | 'missing' | 'unverified' | 'rejected' | 'unknown';

export interface FieldProvenance {
	path: string;
	value?: unknown;
	source: ProvenanceSource;
	raw?: string | null;
	confidence?: number | null;
	status?: ProvenanceStatus;
}

export interface DraftSlotError {
	slot_code?: string;
	path?: string;
	message: string;
}

export type CaptureFallbackAction = 'other' | 'later' | 'unknown';

export type CaptureStatus =
	'processing' | 'unclear' | 'offline' | 'transcribed' | 'saved' | 'failed';

export type DraftOperation = 'create' | 'update' | 'delete';

export interface EntityDraftBundleItem {
	entity_type: string;
	operation: DraftOperation;
	payload: Record<string, unknown>;
}

export interface DraftScheduleItem {
	label: string;
	date?: string;
	note?: string;
}

export interface EntityDraft {
	session_id?: string;
	schema_version?: string;
	intent?: string;
	intent_confidence?: number;
	draft_version: number;
	bundle: EntityDraftBundleItem[];
	field_provenance: FieldProvenance[];
	missing_required?: string[];
	missing_recommended?: string[];
	validation_errors?: DraftSlotError[];
	warnings?: string[];
	requires_confirmation?: boolean;
	species_status?: 'VERIFIED' | 'UNVERIFIED' | string;
	schedule_preview?: DraftScheduleItem[];
}

export interface DraftDisplayLine {
	key: string;
	label: string;
	/** Shown next to the label; `text` is the same pair on one line. */
	value: string;
	text: string;
	previousText?: string;
	provenance?: FieldProvenance;
}

export interface DraftDisplayRow {
	key: string;
	bundleIndex: number;
	entityType: string;
	entityLabel: string;
	lines: string[];
	fieldLines: DraftDisplayLine[];
	provenance: FieldProvenance[];
}

export interface CaptureChoice {
	value: string;
	label: string;
	description?: string;
	icon?: IconName;
}

export interface OfflineQueueItem {
	id: string;
	label: string;
	kind?: 'voice' | 'log' | 'photo' | 'harvest' | string;
	status: 'pending' | 'transcribing' | 'syncing' | 'transcribed' | 'saved' | 'failed';
	detail?: string;
}
