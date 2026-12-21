import { describe, expect, it } from 'vitest';
import { formatDraftRows } from '#lib/features/capture/draft-display';
import type { EntityDraft } from '#lib/features/capture/types';
import type { CaptureDraft, CaptureSessionResponse } from '#lib/kernel/api';
import { buildDraftEditTargets, coerceDraftEditValue } from '../draft-edit';

function sessionWith(drafts: CaptureDraft[]): CaptureSessionResponse {
	return {
		sessionId: 'sess-household',
		state: 'CONFIRMING',
		draftVersion: 2,
		schemaVersion: 1,
		context: {},
		expiresAt: '2026-12-20T13:00:00.000Z',
		discardReason: null,
		assistantQuestion: null,
		options: [],
		drafts,
		turns: [],
	};
}

const householdDraft: CaptureDraft = {
	draftId: 'draft-hh',
	operation: 'UPDATE',
	entityType: 'HOUSEHOLD_PROFILE',
	payload: {
		intent: 'update_household_profile',
		displayName: 'Nguyễn Thị Lan',
		provinceCode: '01',
		communeCode: '00004',
		goals: ['market_sale'],
		sensitiveGroups: ['children'],
	},
	fieldProvenance: [
		{ path: 'displayName', value: 'Nguyễn Thị Lan', source: 'user_voice', status: 'confirmed' },
		{ path: 'goals', value: ['market_sale'], source: 'user_voice', status: 'approx' },
		{ path: 'sensitiveGroups', value: ['children'], source: 'context', status: 'deferred' },
	],
	missingRequired: [],
	missingRecommended: [],
	warnings: [],
	status: 'AWAITING_CONFIRM',
};

describe('Household profile proposal UI model (P3.1)', () => {
	it('builds editable targets for household fields with readable values and options', () => {
		const targets = buildDraftEditTargets(sessionWith([householdDraft]), 0);
		expect(targets.map((target) => target.path)).toEqual([
			'displayName',
			'location',
			'goals',
			'sensitiveGroups',
		]);
		expect(targets[0]?.fieldLabel).toBe('Họ và tên');
		expect(targets[1]?.value).toBe('Ba Đình, Hà Nội');
		expect(targets[2]?.value).toBe('Bán ra thị trường');
		expect(targets[2]?.options.map((option) => option.value)).toContain('market_sale');
		expect(targets[3]?.options.map((option) => option.value)).toContain('children');
	});

	it('coerces labels back to canonical goal/group codes', () => {
		expect(coerceDraftEditValue('goals', 'Tự cung tự cấp, Bán ra thị trường')).toEqual([
			'family_food',
			'market_sale',
		]);
		expect(coerceDraftEditValue('sensitiveGroups', 'Trẻ nhỏ')).toEqual(['children']);
		expect(coerceDraftEditValue('location', 'Ba Đình, Hà Nội')).toBe('Ba Đình, Hà Nội');
	});

	it('renders household labels, provenance status prefixes and old→new diff', () => {
		const draft: EntityDraft = {
			draft_version: 2,
			bundle: [
				{
					entity_type: 'HOUSEHOLD_PROFILE',
					operation: 'update' as const,
					payload: householdDraft.payload,
				},
			],
			field_provenance: householdDraft.fieldProvenance.map((entry) => ({
				path: `bundle[0].payload.${entry.path}`,
				value: entry.value,
				source: entry.source as EntityDraft['field_provenance'][number]['source'],
				status: entry.status as EntityDraft['field_provenance'][number]['status'],
			})),
		};
		const rows = formatDraftRows(draft, {
			previous: {
				displayName: 'Lan',
				provinceCode: '01',
				communeCode: '00004',
				goals: ['family_food'],
				sensitiveGroups: [],
			},
		});
		const row = rows[0];
		expect(row?.entityLabel).toBe('Hồ sơ hộ');
		expect(row?.fieldLines[0]?.text).toBe('Họ và tên: Nguyễn Thị Lan');
		expect(row?.fieldLines[0]?.previousText).toBe('Cũ: Lan');
		const byKey = new Map(row?.fieldLines.map((line) => [line.key, line]));
		expect(byKey.get('provinceCode')?.text).toBe('Tỉnh/thành: Hà Nội');
		expect(byKey.get('communeCode')?.text).toBe('Xã/phường: Ba Đình');
		expect(byKey.get('goals')?.text).toBe('Mục tiêu: ~Bán ra thị trường');
		expect(byKey.get('goals')?.previousText).toBe('Cũ: Tự cung tự cấp');
		expect(byKey.get('sensitiveGroups')?.text).toBe('Nhóm cần chú ý: ?Trẻ nhỏ');
		expect(byKey.get('provinceCode')?.previousText).toBeUndefined();
	});

	it('falls back to raw location codes when the catalog cannot resolve them', () => {
		const unknownDraft: CaptureDraft = {
			...householdDraft,
			payload: {
				intent: 'update_household_profile',
				provinceCode: '99',
				communeCode: '99999',
			},
		};
		const session = sessionWith([unknownDraft]);
		const targets = buildDraftEditTargets(session, 0);
		expect(targets[0]?.path).toBe('location');
		expect(targets[0]?.value).toBe('99999, 99');
		const rows = formatDraftRows({
			draft_version: 2,
			bundle: [
				{
					entity_type: 'HOUSEHOLD_PROFILE',
					operation: 'update',
					payload: unknownDraft.payload,
				},
			],
			field_provenance: [],
		});
		const byKey = new Map(rows[0]?.fieldLines.map((line) => [line.key, line]));
		expect(byKey.get('provinceCode')?.text).toBe('Tỉnh/thành: 99');
		expect(byKey.get('communeCode')?.text).toBe('Xã/phường: 99999');
	});

	it('renders deferred optional slots as ? and exposes them as chip/voice edit targets', () => {
		const onboardingDraft: CaptureDraft = {
			...householdDraft,
			payload: {
				intent: 'onboarding_conversation',
				displayName: 'Nguyễn Thị Lan',
				provinceCode: '01',
				communeCode: '00004',
			},
			fieldProvenance: [
				{ path: 'displayName', value: 'Nguyễn Thị Lan', source: 'context', status: 'confirmed' },
				{ path: 'goals', value: null, source: 'user_skip', status: 'deferred' },
				{ path: 'sensitiveGroups', value: null, source: 'user_skip', status: 'deferred' },
			],
		};
		const targets = buildDraftEditTargets(sessionWith([onboardingDraft]), 0);
		expect(targets.map((target) => target.path)).toEqual([
			'displayName',
			'location',
			'goals',
			'sensitiveGroups',
		]);
		expect(targets.find((target) => target.path === 'goals')?.options.length).toBeGreaterThan(0);

		const rows = formatDraftRows({
			draft_version: 2,
			bundle: [
				{
					entity_type: 'HOUSEHOLD_PROFILE',
					operation: 'update',
					payload: onboardingDraft.payload,
				},
			],
			field_provenance: onboardingDraft.fieldProvenance.map((entry) => ({
				path: `bundle[0].payload.${entry.path}`,
				value: entry.value,
				source: entry.source as EntityDraft['field_provenance'][number]['source'],
				status: entry.status as EntityDraft['field_provenance'][number]['status'],
			})),
		});
		const byKey = new Map(rows[0]?.fieldLines.map((line) => [line.key, line]));
		expect(byKey.get('goals')?.text).toBe('Mục tiêu: ?');
		expect(byKey.get('sensitiveGroups')?.text).toBe('Nhóm cần chú ý: ?');
		expect(byKey.get('goals')?.provenance).toMatchObject({
			source: 'user_skip',
			status: 'deferred',
		});
	});

	it('renders deferred scale once on the production unit and not on the site', () => {
		const rows = formatDraftRows({
			draft_version: 3,
			bundle: [
				{
					entity_type: 'SITE',
					operation: 'create',
					payload: { intent: 'create_crop_planting', siteType: 'LUONG', name: 'Luống Cải ngọt' },
				},
				{
					entity_type: 'PRODUCTION_UNIT',
					operation: 'create',
					payload: {
						intent: 'create_crop_planting',
						speciesLabel: 'Cải ngọt',
						domain: 'CROP',
						startDate: '2026-12-18T00:00:00.000Z',
					},
				},
			],
			field_provenance: [
				{ path: 'bundle[0].payload.areaM2', value: null, source: 'user_skip', status: 'deferred' },
				{
					path: 'bundle[1].payload.stockCount',
					value: null,
					source: 'user_skip',
					status: 'deferred',
				},
			],
		});
		expect(rows[0]?.fieldLines.some((line) => line.key === 'areaM2')).toBe(false);
		const byKey = new Map(rows[1]?.fieldLines.map((line) => [line.key, line]));
		expect(byKey.get('productionScale')?.text).toBe('Quy mô: ?');
	});
});
