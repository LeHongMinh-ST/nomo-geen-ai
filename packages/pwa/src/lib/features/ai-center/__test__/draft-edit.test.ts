import { describe, expect, it } from 'vitest';
import type { CaptureDraft, CaptureSessionResponse } from '#lib/kernel/api';
import { buildDraftEditTargets, coerceDraftEditValue } from '../draft-edit';

function sessionWith(drafts: CaptureDraft[]): CaptureSessionResponse {
	return {
		sessionId: 'sess-1',
		state: 'CONFIRMING',
		draftVersion: 1,
		schemaVersion: 1,
		context: {},
		expiresAt: '2026-12-17T13:00:00.000Z',
		discardReason: null,
		assistantQuestion: null,
		options: [],
		drafts,
		turns: [],
	};
}

function draft(
	partial: Partial<CaptureDraft> & Pick<CaptureDraft, 'entityType' | 'payload'>,
): CaptureDraft {
	return {
		draftId: 'draft-1',
		operation: 'CREATE',
		fieldProvenance: [],
		missingRequired: [],
		missingRecommended: [],
		warnings: [],
		status: 'DRAFT',
		...partial,
	};
}

describe('AI Center draft edit targets', () => {
	it('returns every editable field of a farm profile draft', () => {
		const session = sessionWith([
			draft({
				entityType: 'FARM_PROFILE',
				payload: {
					intent: 'declare_farm_profile',
					displayName: 'Vườn nhà Lan',
					areaM2: 50,
					soilType: 'đất thịt',
					waterSource: 'giếng khoan',
				},
			}),
		]);

		const targets = buildDraftEditTargets(session, 0);

		expect(targets.map((target) => target.path)).toEqual([
			'displayName',
			'areaM2',
			'purpose',
			'soilType',
			'waterSource',
			'baselineInputNote',
			'expectedStartAt',
		]);
		expect(targets.map((target) => target.fieldLabel)).toEqual([
			'Tên vườn',
			'Diện tích (m²)',
			'Mục đích',
			'Loại đất',
			'Nguồn nước',
			'Ghi chú vật tư nền',
			'Bắt đầu dự kiến',
		]);
		expect(targets[0]?.value).toBe('Vườn nhà Lan');
		expect(targets[1]?.value).toBe('50');
	});

	it('offers only the changed fields when an existing garden is edited', () => {
		const session = sessionWith([
			draft({
				entityType: 'FARM_PROFILE',
				payload: { intent: 'update_farm_profile', areaM2: 50 },
			}),
		]);
		expect(buildDraftEditTargets(session, 0).map((target) => target.path)).toEqual(['areaM2']);
	});

	it('reads and writes the planned start as a day', () => {
		const session = sessionWith([
			draft({
				entityType: 'FARM_PROFILE',
				payload: { intent: 'declare_farm_profile', expectedStartAt: '2026-12-29T00:00:00.000Z' },
			}),
		]);
		const target = buildDraftEditTargets(session, 0).find(
			(item) => item.path === 'expectedStartAt',
		);
		expect(target?.value).toBe('29/12/2026');
		expect(coerceDraftEditValue('expectedStartAt', '5/1/2027')).toBe('2027-01-05');
	});

	it('returns all site, planting and care event fields with their options', () => {
		const session = sessionWith([
			draft({
				entityType: 'SITE',
				payload: {
					intent: 'create_crop_planting',
					localRef: 'site',
					siteType: 'LUONG',
					name: 'Luống cải ngọt',
					areaM2: 10,
				},
			}),
			draft({
				entityType: 'PRODUCTION_UNIT',
				payload: {
					intent: 'create_crop_planting',
					localRef: 'unit',
					speciesId: 'CROP_CABBAGE_SWEET',
					speciesLabel: 'Cải ngọt',
					startDate: '2026-12-18T00:00:00.000Z',
				},
			}),
			draft({
				entityType: 'EVENT_LOG',
				payload: {
					intent: 'log_care_event',
					eventType: 'watering',
					occurredAt: '2026-12-18T01:00:00.000Z',
					note: 'Tưới sáng',
				},
			}),
		]);

		const siteTargets = buildDraftEditTargets(session, 0);
		expect(siteTargets.map((target) => target.path)).toEqual(['siteType', 'name', 'areaM2']);
		expect(siteTargets[0]?.options.map((option) => option.value)).toContain('LUONG');

		const unitTargets = buildDraftEditTargets(session, 1);
		expect(unitTargets.map((target) => target.path)).toEqual(['speciesId', 'startDate']);
		expect(unitTargets[0]?.value).toBe('Cải ngọt');

		const eventTargets = buildDraftEditTargets(session, 2);
		expect(eventTargets.map((target) => target.path)).toEqual(['eventType', 'occurredAt', 'note']);
		expect(eventTargets[0]?.allowText).toBe(false);
		expect(eventTargets[0]?.options.map((option) => option.value)).toContain('watering');
	});

	it('coerces numeric edit values for area and quantity fields', () => {
		expect(coerceDraftEditValue('areaM2', ' 12,5 ')).toBe(12.5);
		expect(coerceDraftEditValue('areaM2', '1.000')).toBe(1000);
		expect(coerceDraftEditValue('quantity', '3')).toBe(3);
		expect(coerceDraftEditValue('note', '  tưới sáng  ')).toBe('tưới sáng');
		expect(coerceDraftEditValue('areaM2', 'không rõ')).toBe('không rõ');
	});
});
