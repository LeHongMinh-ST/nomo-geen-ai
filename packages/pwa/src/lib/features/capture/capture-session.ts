import { ApiError } from '#lib/kernel/api/errors';
import type {
	CaptureDraft,
	CaptureFieldProvenance,
	CaptureSessionResponse,
} from '#lib/kernel/api/types';
import type {
	DraftOperation,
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

export function createIdempotencyKey(): string {
	const random =
		typeof globalThis.crypto?.randomUUID === 'function'
			? globalThis.crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
	return `capture-${random}`;
}
