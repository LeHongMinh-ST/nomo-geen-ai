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
