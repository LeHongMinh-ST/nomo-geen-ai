import { describe, expect, it } from 'vitest';
import { ApiError } from '#lib/kernel/api/errors';
import type { CaptureSessionResponse } from '#lib/kernel/api/types';
import {
	isSafetyBlockedSession,
	isStaleConflict,
	mapCaptureSessionToDraft,
	missingSlotForSession,
} from '../capture-session';
import { formatDraftRows } from '../draft-display';

const session: CaptureSessionResponse = {
	sessionId: 'sess-1',
	state: 'CONFIRMING',
	draftVersion: 2,
	schemaVersion: 1,
	context: { screen: 'voice' },
	expiresAt: '2026-12-17T13:00:00.000Z',
	discardReason: null,
	assistantQuestion: 'Bạn xác nhận lưu?',
	options: [],
	drafts: [
		{
			draftId: 'draft-site',
			operation: 'CREATE',
			entityType: 'SITE',
			payload: {
				intent: 'create_crop_planting',
				localRef: 'site',
				siteType: 'LUONG',
				name: 'Luống Cải ngọt',
			},
			fieldProvenance: [
				{ path: 'siteType', value: 'LUONG', source: 'user_text', status: 'auto' },
				{ path: 'name', value: 'Luống Cải ngọt', source: 'default', status: 'auto' },
			],
			missingRequired: [],
			missingRecommended: ['area_m2'],
			warnings: [],
			status: 'AWAITING_CONFIRM',
		},
		{
			draftId: 'draft-unit',
			operation: 'CREATE',
			entityType: 'PRODUCTION_UNIT',
			payload: {
				intent: 'create_crop_planting',
				siteRef: 'site',
				localRef: 'unit',
				speciesId: 'CROP_CABBAGE_SWEET',
				speciesLabel: 'Cải ngọt',
				catalogStatus: 'VERIFIED',
			},
			fieldProvenance: [
				{
					path: 'speciesId',
					value: 'CROP_CABBAGE_SWEET',
					source: 'user_chip',
					status: 'confirmed',
				},
				{ path: 'speciesLabel', value: 'Cải ngọt', source: 'user_chip', status: 'confirmed' },
			],
			missingRequired: [],
			missingRecommended: [],
			warnings: ['Yêu cầu dùng thuốc/bón phân/hóa chất chưa được lưu.'],
			status: 'AWAITING_CONFIRM',
		},
	],
	turns: [],
};

describe('capture session adapter', () => {
	it('maps API drafts and provenance paths into the draft view model', () => {
		const draft = mapCaptureSessionToDraft(session);
		expect(draft).not.toBeNull();
		expect(draft?.draft_version).toBe(2);
		expect(draft?.intent).toBe('create_crop_planting');
		expect(draft?.species_status).toBe('VERIFIED');
		expect(draft?.bundle).toHaveLength(2);
		expect(draft?.bundle[0]?.operation).toBe('create');
		expect(draft?.missing_recommended).toEqual(['area_m2']);
		expect(draft?.warnings).toEqual(['Yêu cầu dùng thuốc/bón phân/hóa chất chưa được lưu.']);
		expect(draft?.field_provenance).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					path: 'bundle[0].payload.siteType',
					source: 'user_text',
					status: 'auto',
				}),
				expect.objectContaining({
					path: 'bundle[1].payload.speciesId',
					source: 'user_chip',
					status: 'confirmed',
				}),
			]),
		);
	});

	it('formats backend camelCase payloads with per-field provenance badges', () => {
		const draft = mapCaptureSessionToDraft(session);
		if (!draft) throw new Error('Expected draft');
		const rows = formatDraftRows(draft);
		const siteRow = rows[0];
		const unitRow = rows[1];
		expect(siteRow?.lines).toEqual(['Loại khu vực: Luống', 'Tên: Luống Cải ngọt']);
		expect(siteRow?.fieldLines[0]?.provenance).toMatchObject({
			path: 'bundle[0].payload.siteType',
			source: 'user_text',
		});
		expect(siteRow?.fieldLines[1]?.provenance).toMatchObject({
			path: 'bundle[0].payload.name',
			source: 'default',
		});
		expect(unitRow?.lines).toEqual(['Loài: Cải ngọt']);
		expect(unitRow?.fieldLines[0]?.provenance).toMatchObject({
			path: 'bundle[1].payload.speciesLabel',
			source: 'user_chip',
			status: 'confirmed',
		});
	});

	it('uses the latest provenance entry when correct-field appends the same field', () => {
		const unitIndex = 1;
		const editedSession: CaptureSessionResponse = {
			...session,
			drafts: session.drafts.map((draft, index) =>
				index === unitIndex
					? {
							...draft,
							payload: {
								...draft.payload,
								speciesId: 'CROP_TOMATO',
								speciesLabel: 'Cà chua',
							},
							fieldProvenance: [
								...draft.fieldProvenance,
								{
									path: 'speciesId',
									value: 'CROP_TOMATO',
									source: 'user_text',
									status: 'confirmed',
								},
								{
									path: 'speciesLabel',
									value: 'Cà chua',
									source: 'user_text',
									status: 'confirmed',
								},
							],
						}
					: draft,
			),
		};
		const draft = mapCaptureSessionToDraft(editedSession);
		if (!draft) throw new Error('Expected draft');
		const rows = formatDraftRows(draft);
		const speciesLine = rows[unitIndex]?.fieldLines.find((line) => line.key === 'speciesLabel');
		expect(speciesLine?.text).toBe('Loài: Cà chua');
		expect(speciesLine?.provenance).toMatchObject({
			path: 'bundle[1].payload.speciesLabel',
			value: 'Cà chua',
			source: 'user_text',
			status: 'confirmed',
		});
	});

	it('derives missing chip slot and safety-blocked sessions from backend responses', () => {
		const unitDraft = session.drafts[1];
		if (!unitDraft) throw new Error('Expected unit draft');
		const clarify: CaptureSessionResponse = {
			...session,
			state: 'CLARIFYING',
			drafts: [
				{
					...unitDraft,
					missingRequired: ['species'],
				},
			],
		};
		expect(missingSlotForSession(clarify)).toBe('species');

		const templateClarify: CaptureSessionResponse = {
			...session,
			state: 'CLARIFYING',
			drafts: [
				{
					...unitDraft,
					missingRequired: ['template'],
				},
			],
		};
		expect(missingSlotForSession(templateClarify)).toBe('target');

		const blocked: CaptureSessionResponse = {
			...session,
			state: 'DISCARDED',
			discardReason: 'SAFETY_HANDOFF_NOT_AVAILABLE',
			drafts: [],
		};
		expect(isSafetyBlockedSession(blocked)).toBe(true);
		expect(
			isSafetyBlockedSession({ ...blocked, state: 'DISCARDED', discardReason: 'USER_CANCELLED' }),
		).toBe(false);
	});

	it('detects stale DRAFT_VERSION_CONFLICT 409 errors', () => {
		expect(
			isStaleConflict(new ApiError('DRAFT_VERSION_CONFLICT', 'Bản nháp đã thay đổi.', 409)),
		).toBe(true);
		expect(isStaleConflict(new ApiError('SESSION_EXPIRED', 'Hết hạn.', 409))).toBe(false);
		expect(isStaleConflict(new Error('network'))).toBe(false);
	});
});
