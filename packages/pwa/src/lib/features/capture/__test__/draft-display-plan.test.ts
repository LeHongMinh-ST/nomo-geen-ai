import { expect, it } from 'vitest';
import { formatDraftRows } from '../draft-display';
import type { EntityDraft } from '../types';

it('shows a care plan by stage and hides internal flags', () => {
	const [row] = formatDraftRows({
		field_provenance: [],
		bundle: [
			{
				entity_type: 'CARE_PLAN',
				payload: {
					intent: 'request_care_plan',
					planned: true,
					startDate: '2026-12-23',
					tasks: [
						{ title: 'Gieo hạt', dueDate: '2026-12-23', stage: 'Gieo trồng' },
						{ title: 'Kiểm tra độ ẩm đất', dueDate: '2026-12-26', stage: 'Nảy mầm' },
						{ title: 'Kiểm tra nảy mầm', dueDate: '2026-12-30', stage: 'Nảy mầm' },
					],
				},
			},
		],
	} as unknown as EntityDraft);
	expect(row?.lines.slice(1)).toEqual([
		'Gieo trồng: 23/12 Gieo hạt',
		'Nảy mầm: 26/12 Kiểm tra độ ẩm đất; 30/12 Kiểm tra nảy mầm',
	]);
});

it('shows the care plan place instead of the raw unit id', () => {
	const [row] = formatDraftRows({
		field_provenance: [],
		bundle: [
			{
				entity_type: 'CARE_PLAN',
				payload: {
					intent: 'request_care_plan',
					unitId: '01a29cf6-f9c9-74c1-aabc-2d1e4560d9ef',
					speciesLabel: 'Cải ngọt',
					unit: {
						id: '01a29cf6-f9c9-74c1-aabc-2d1e4560d9ef',
						speciesLabel: 'Cải ngọt',
						siteName: 'Luống cải',
					},
					startDate: '2026-12-22',
					tasks: [],
				},
			},
		],
	} as unknown as EntityDraft);
	expect(row?.lines).toEqual([
		'Loài: Cải ngọt',
		'Nơi trồng: Luống cải',
		'Ngày bắt đầu: 22/12/2026',
	]);
	expect(row?.lines.join(' ')).not.toContain('01a29cf6');
});
