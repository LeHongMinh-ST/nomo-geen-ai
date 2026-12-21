import { ApiError } from '#lib/kernel/api/errors';
import type {
	CaptureDraft,
	CaptureFieldProvenance,
	CaptureSessionResponse,
} from '#lib/kernel/api/types';
import type {
	DraftOperation,
	DraftSlotError,
	EntityDraft,
	EntityDraftBundleItem,
	FieldProvenance,
	ProvenanceSource,
	ProvenanceStatus,
} from './types';

function mapDraftBundle(drafts: CaptureDraft[]): EntityDraftBundleItem[] {
	return drafts.map((draft) => ({
		entity_type: draft.entityType,
		operation: draft.operation.toLowerCase() as DraftOperation,
		payload: draft.payload,
	}));
}

function mapProvenance(entry: CaptureFieldProvenance, bundleIndex: number): FieldProvenance {
	return {
		path: `bundle[${bundleIndex}].payload.${entry.path}`,
		value: entry.value,
		raw: typeof entry.rawValue === 'string' ? entry.rawValue : null,
		source: entry.source as ProvenanceSource,
		status: entry.status as ProvenanceStatus,
		confidence: entry.confidence ?? null,
	};
}

function uniqueStrings(values: string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const value of values) {
		if (!value || seen.has(value)) continue;
		seen.add(value);
		result.push(value);
	}
	return result;
}

/** Adapt the backend capture session into the view model rendered by draft components. */
export function mapCaptureSessionToDraft(
	session: CaptureSessionResponse | null,
): EntityDraft | null {
	if (!session || session.drafts.length === 0) return null;
	const unitDraft = session.drafts.find((draft) => draft.entityType === 'PRODUCTION_UNIT');
	const catalogStatus = unitDraft?.payload.catalogStatus;
	const speciesStatus =
		catalogStatus === 'UNVERIFIED'
			? 'UNVERIFIED'
			: catalogStatus === 'VERIFIED'
				? 'VERIFIED'
				: undefined;
	const careDraft = session.drafts.find((draft) => draft.entityType === 'CARE_PLAN');
	const rawTasks = Array.isArray(careDraft?.payload.tasks) ? careDraft.payload.tasks : [];
	const schedulePreview = rawTasks
		.map((task) => {
			if (!task || typeof task !== 'object') return null;
			const record = task as Record<string, unknown>;
			const label = typeof record.title === 'string' ? record.title.trim() : '';
			if (!label) return null;
			const date = typeof record.dueDate === 'string' ? record.dueDate : undefined;
			const note =
				typeof record.dueTime === 'string'
					? record.dueTime
					: typeof record.instructions === 'string'
						? record.instructions
						: undefined;
			return {
				label,
				...(date ? { date } : {}),
				...(note ? { note } : {}),
			};
		})
		.filter((item): item is { label: string; date?: string; note?: string } => item !== null);
	return {
		draft_version: session.draftVersion,
		intent:
			typeof session.drafts[0]?.payload.intent === 'string'
				? (session.drafts[0].payload.intent as string)
				: undefined,
		schema_version: String(session.schemaVersion),
		bundle: mapDraftBundle(session.drafts),
		field_provenance: session.drafts.flatMap((draft, bundleIndex) =>
			draft.fieldProvenance.map((entry) => mapProvenance(entry, bundleIndex)),
		),
		missing_required: uniqueStrings(session.drafts.flatMap((draft) => draft.missingRequired ?? [])),
		missing_recommended: uniqueStrings(
			session.drafts.flatMap((draft) => draft.missingRecommended ?? []),
		),
		warnings: uniqueStrings(session.drafts.flatMap((draft) => draft.warnings ?? [])),
		requires_confirmation: true,
		...(speciesStatus ? { species_status: speciesStatus } : {}),
		...(schedulePreview.length ? { schedule_preview: schedulePreview } : {}),
		validation_errors: session.drafts.flatMap((draft, bundleIndex) =>
			(draft.missingRequired ?? []).map((slot) => ({
				slot_code: slot,
				path: `bundle[${bundleIndex}]`,
				message: 'Còn thiếu thông tin bắt buộc',
			})),
		),
	};
}

/**
 * The backend asks for missing slots via draft.missingRequired. Map them to
 * chip slots accepted by the endpoint; a missing care template offers unit
 * ids as options and therefore uses the target chip slot.
 */
export function missingSlotForSession(session: CaptureSessionResponse | null): string | undefined {
	if (!session) return undefined;
	for (const draft of session.drafts) {
		for (const slot of draft.missingRequired ?? []) {
			if (
				slot === 'species' ||
				slot === 'target' ||
				slot === 'eventType' ||
				slot === 'householdLocation' ||
				slot === 'householdProfileUpdate'
			) {
				return slot;
			}
			if (slot === 'template') return 'target';
		}
	}
	return undefined;
}

export function isSafetyBlockedSession(session: CaptureSessionResponse | null): boolean {
	if (!session) return false;
	if (session.state !== 'DISCARDED' || session.drafts.length > 0) return false;
	return session.discardReason === 'SAFETY_HANDOFF_NOT_AVAILABLE';
}

export function isStaleConflict(error: unknown): boolean {
	return (
		error instanceof ApiError && error.status === 409 && error.code === 'DRAFT_VERSION_CONFLICT'
	);
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
	for (const key of keys) {
		const value = record[key];
		if (typeof value === 'string' && value.trim()) return value.trim();
	}
	return undefined;
}

function fieldKeyFromPath(path: string): string {
	const stripped = path.replace(/^bundle\[\d+\]\./, '').replace(/^payload\./, '');
	const dot = stripped.lastIndexOf('.');
	return dot >= 0 ? stripped.slice(dot + 1) : stripped;
}

function messageFrom(record: Record<string, unknown>, fallback: string): string {
	const raw = record.message ?? record.constraints ?? record.error;
	if (typeof raw === 'string' && raw.trim()) return raw.trim();
	if (Array.isArray(raw)) {
		const joined = raw
			.filter((item): item is string => typeof item === 'string')
			.join(' ')
			.trim();
		if (joined) return joined;
	}
	return fallback;
}

function parseSlotErrorItem(item: unknown, fallbackMessage: string): DraftSlotError | null {
	if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
	const record = item as Record<string, unknown>;
	const explicitPath = firstString(record, ['path', 'property']);
	const explicitField = firstString(record, ['field']);
	const rawPath = explicitPath ?? explicitField ?? '';
	const rawSlot = firstString(record, ['slot_code', 'slotCode', 'code']) ?? explicitField ?? '';
	const path = rawPath.trim();
	const slotCode =
		rawSlot && (rawSlot.includes('.') || rawSlot.startsWith('bundle['))
			? fieldKeyFromPath(rawSlot)
			: rawSlot.trim();
	if (!path && !slotCode) return null;
	return {
		...(slotCode ? { slot_code: slotCode } : {}),
		...(path ? { path } : {}),
		message: messageFrom(record, fallbackMessage),
	};
}

/**
 * Map per-field validation errors from an API error envelope into slot errors
 * rendered on the confirmation card. Supports `details.slotErrors` / `errors`
 * arrays, single `{ field, message }` details, and `details.missing` slots.
 */
export function slotErrorsFromApiError(error: unknown): DraftSlotError[] {
	if (!(error instanceof ApiError) || error.details === undefined) return [];
	const details = error.details;
	const fallbackMessage = error.message;
	const result: DraftSlotError[] = [];
	const add = (item: unknown): void => {
		const parsed = parseSlotErrorItem(item, fallbackMessage);
		if (parsed) result.push(parsed);
	};
	if (Array.isArray(details)) {
		for (const item of details) add(item);
		return result;
	}
	if (!details || typeof details !== 'object') return result;
	const record = details as Record<string, unknown>;
	for (const key of [
		'slotErrors',
		'slot_errors',
		'errors',
		'validationErrors',
		'validation_errors',
		'fieldErrors',
		'field_errors',
	]) {
		const value = record[key];
		if (Array.isArray(value)) {
			for (const item of value) add(item);
		}
	}
	if (Array.isArray(record.missing)) {
		for (const slot of record.missing) {
			if (typeof slot === 'string' && slot.trim()) {
				result.push({ slot_code: slot.trim(), message: fallbackMessage });
			}
		}
	}
	if (result.length === 0) {
		if (firstString(record, ['field', 'slot_code', 'slotCode', 'path', 'property'])) {
			add(record);
		} else {
			for (const [field, value] of Object.entries(record)) {
				if (typeof value === 'string' && value.trim()) {
					result.push({ slot_code: field, message: value.trim() });
				}
			}
		}
	}
	return result;
}

export function createIdempotencyKey(): string {
	const random =
		typeof globalThis.crypto?.randomUUID === 'function'
			? globalThis.crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
	return `capture-${random}`;
}
