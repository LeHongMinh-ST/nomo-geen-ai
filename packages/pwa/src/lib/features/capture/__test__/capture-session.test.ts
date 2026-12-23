import { describe, expect, it } from 'vitest';
import { ApiError } from '#lib/kernel/api/errors';
import type { CaptureSessionResponse } from '#lib/kernel/api/types';
import {
	isSafetyBlockedSession,
	isStaleConflict,
	mapCaptureSessionToDraft,
	missingSlotForSession,
} from '../capture-session';
import { draftSpeechText, formatDraftRows } from '../draft-display';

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
		expect(siteRow?.lines).toEqual(['Kiểu: Luống', 'Tên: Luống Cải ngọt', 'Diện tích: Chưa có']);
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

	it('shows Vietnam time, hides the repeated domain and speaks symbols as words', () => {
		const rows = formatDraftRows({
			bundle: [
				{
					entity_type: 'SITE',
					operation: 'create',
					payload: { intent: 'create_crop_planting', name: 'Luống Cải xanh' },
				},
				{
					entity_type: 'PRODUCTION_UNIT',
					operation: 'create',
					payload: {
						intent: 'create_crop_planting',
						domain: 'CROP',
						speciesLabel: 'Cải xanh',
						startDate: '2026-12-21T18:30:00.000Z',
						areaM2: 10,
						area_precision: 'approx',
					},
				},
				{
					entity_type: 'EVENT_LOG',
					operation: 'create',
					payload: { intent: 'create_crop_planting', occurredAt: '2026-12-22T06:31:46.409Z' },
				},
			],
			field_provenance: [],
			missing_recommended: ['area_m2'],
		} as unknown as Parameters<typeof formatDraftRows>[0]);
		expect(rows[0]?.lines).toEqual(['Tên: Luống Cải xanh', 'Diện tích: Chưa có']);
		expect(rows[1]?.lines).toEqual([
			'Loài: Cải xanh',
			'Ngày bắt đầu: 22/12/2026',
			'Diện tích: ~10 m²',
		]);
		expect(rows[2]?.lines).toEqual(['Thời điểm: 22/12/2026 13:31']);
		expect(draftSpeechText(rows)).toContain('Diện tích: khoảng 10 mét vuông');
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

	it('maps CARE_PLAN tasks to schedule preview and shows garden profile labels', () => {
		const careSession: CaptureSessionResponse = {
			...session,
			drafts: [
				{
					draftId: 'draft-care',
					operation: 'CREATE',
					entityType: 'CARE_PLAN',
					payload: {
						intent: 'request_care_plan',
						unitId: 'unit-1',
						speciesLabel: 'Cải ngọt',
						startDate: '2026-12-18',
						contextSnapshot: { secret: true },
						tasks: [
							{ title: 'Tưới nước', dueDate: '2026-12-18', dueTime: '07:00' },
							{ title: 'Bón thúc', dueDate: '2026-12-19' },
							{ title: 'Tưới nước', dueDate: '2026-12-19', dueTime: '07:00' },
							{ title: 'Tưới nước', dueDate: '2026-12-20', dueTime: '07:00' },
						],
					},
					fieldProvenance: [
						{ path: 'startDate', value: '2026-12-18', source: 'context', status: 'auto' },
					],
					missingRequired: [],
					missingRecommended: [],
					warnings: [],
					status: 'AWAITING_CONFIRM',
				},
			],
		};
		const draft = mapCaptureSessionToDraft(careSession);
		if (!draft) throw new Error('Expected draft');
		expect(draft.schedule_preview).toEqual([
			{ label: 'Tưới nước (mỗi ngày đến 20/12)', date: '2026-12-18', note: '07:00' },
			{ label: 'Bón thúc', date: '2026-12-19' },
		]);
		const rows = formatDraftRows(draft);
		expect(rows[0]?.entityLabel).toBe('Kế hoạch chăm sóc');
		expect(rows[0]?.lines).toContain('Ngày bắt đầu: 18/12/2026');
		expect(rows[0]?.lines.some((line) => line.includes('contextSnapshot'))).toBe(false);

		const siteDraft = session.drafts[0];
		if (!siteDraft) throw new Error('Expected site draft');
		const profileSession: CaptureSessionResponse = {
			...session,
			drafts: [
				{
					...siteDraft,
					entityType: 'FARM_PROFILE',
					payload: { meant: true, displayName: 'Vườn nhà Lan', areaM2: 50, soilType: 'đất thịt' },
				},
			],
		};
		const profileDraft = mapCaptureSessionToDraft(profileSession);
		if (!profileDraft) throw new Error('Expected profile draft');
		const profileRows = formatDraftRows(profileDraft);
		expect(profileRows[0]?.entityLabel).toBe('Hồ sơ vườn');
		expect(profileRows[0]?.lines).toEqual(
			expect.arrayContaining(['Tên vườn: Vườn nhà Lan', 'Diện tích: 50 m²', 'Loại đất: đất thịt']),
		);
	});
});
