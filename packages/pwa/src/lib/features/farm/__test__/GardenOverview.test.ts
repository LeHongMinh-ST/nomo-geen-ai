import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type {
	DiagnosisHealthCase,
	FarmProfileResponse,
	FarmProfileSite,
	FarmProfileUnit,
	FarmRecordEvent,
	FarmUnitGrowth,
} from '#lib/kernel/api';
import GardenOverview from '../components/GardenOverview.svelte';
import {
	artKindOf,
	eventsOfSite,
	farmViewOf,
	growthHeadline,
	growthSteps,
	healthStat,
	latestCaseOf,
	nextStepOf,
	pickSite,
	swipedSite,
	weekLabel,
} from '../overview-model';

// 01:00 on the 22nd in Vietnam, still the 21st in UTC.
const now = new Date('2026-12-21T18:00:00.000Z');
const unit = (id: string, siteId: string, speciesLabel = 'Cải ngọt') =>
	({ id, siteId, speciesLabel, domain: 'CROP', status: 'ACTIVE' }) as FarmProfileUnit;
const site = (id: string, name: string, units: FarmProfileUnit[]) =>
	({ id, name, status: 'ACTIVE', areaM2: 100, units }) as FarmProfileSite;
const back = site('s1', 'Sau nhà', [unit('u1', 's1'), unit('u2', 's1', 'Rau muống')]);
const field = site('s2', 'Ruộng', [unit('u3', 's2', 'Ngô')]);
const profile = (over: object = {}) =>
	({
		farm: { displayName: 'Vườn nhà' },
		sites: [back, field],
		care: [],
		plan: { available: true, items: [], activePlan: null, tasks: [] },
		safety: { available: true, windows: [], latestCheck: null },
		...over,
	}) as unknown as FarmProfileResponse;
const growth = (over: object = {}) =>
	({
		unitId: 'u1',
		startDate: '2026-12-10',
		ageDays: 12,
		canPlan: false,
		growth: {
			stages: ['Gieo', 'Mầm', 'Cây con', 'Lớn', 'Hái'].map((label, i) => ({
				label,
				startDay: i * 6,
			})),
			stageIndex: 2,
			expectedHarvestDate: '2027-01-14',
		},
		...over,
	}) as unknown as FarmUnitGrowth;
const sick = (severity: string | null, over: object = {}) =>
	({
		status: 'COMPLETED',
		unitId: 'u1',
		createdAt: '2026-12-19T03:00:00.000Z',
		primaryCandidate: { label: 'Sương mai', severity },
		...over,
	}) as unknown as DiagnosisHealthCase;

describe('garden overview', () => {
	it('opens the right screen for new and old addresses', () => {
		const view = (path: string) => farmViewOf(new URL(`http://x${path}`));
		expect(view('/farm')).toBeNull();
		expect(view('/farm?view=lạ')).toBeNull();
		expect(view('/farm?view=care')).toBe('care');
		expect(view('/farm?taskId=t')).toBe('plan');
		expect(view('/farm?unitId=u#farm-health-heading')).toBe('health');
	});

	it('picks the place that was asked for, then the one with the nearest work', () => {
		const withTask = profile({ plan: { tasks: [{ id: 't', unitId: 'u3' }] } });
		expect(pickSite(withTask, {})?.id).toBe('s2');
		expect(pickSite(withTask, { siteId: 's1' })?.id).toBe('s1');
		expect(pickSite(withTask, { unitId: 'u2' })?.id).toBe('s1');
		expect(pickSite(profile(), { taskId: 'gone', siteId: 'gone' })?.id).toBe('s1');
		expect(pickSite(profile({ sites: [] }), {})).toBeNull();
	});

	it('draws each species as itself and falls back to its domain', () => {
		const kinds = [
			['CROP', 'Cải ngọt', 'leafy'],
			['CROP', 'Rau muống', 'slim'],
			['LIVESTOCK', 'Gà', 'chicken'],
			['LIVESTOCK', 'Vịt đẻ', 'duck'],
			['LIVESTOCK', 'Heo', 'pig'],
			['LIVESTOCK', 'Bò', 'cattle'],
			['AQUA', 'Tôm sú', 'shrimp'],
			['AQUA', 'Cá chép', 'carp'],
			['AQUA', 'Lươn', 'eel'],
			['AQUA', 'Cá trắm', 'fish'],
			['CROP', 'Bắp cải', 'cabbage'],
			['CROP', 'Bắp', 'corn'],
			['CROP', 'Củ cải', 'carrot'],
			['CROP', 'Dưa hấu', 'melon'],
			['CROP', 'Dưa chuột', 'cucumber'],
			['CROP', 'Hồng xiêm', 'mango'],
			['CROP', 'Bơ', 'mango'],
			['LIVESTOCK', 'Dê', 'goat'],
			['LIVESTOCK', 'Trâu', 'buffalo'],
			['LIVESTOCK', 'Chim cút', 'chicken'],
		];
		for (const [domain, speciesLabel, kind] of kinds) {
			expect(artKindOf({ domain, speciesLabel })).toBe(kind);
		}
	});

	it('moves one place per sideways swipe and stops at the ends', () => {
		const sites = [back, field];
		expect(swipedSite(sites, 's1', { x: -80, y: 10 })).toBe(field);
		expect(swipedSite(sites, 's2', { x: 80, y: 10 })).toBe(back);
		expect(swipedSite(sites, 's2', { x: -80, y: 0 })).toBeNull();
		expect(swipedSite(sites, 's1', { x: -80, y: 60 })).toBeNull();
		expect(swipedSite(sites, 's1', { x: -20, y: 0 })).toBeNull();
	});

	it('puts due work first, then a disease, then planning', () => {
		const base = { sick: false, canPlan: false, now };
		expect(nextStepOf({ ...base, sick: true, dueOn: '2026-12-22' })).toBe('task-due');
		expect(nextStepOf({ ...base, sick: true, dueOn: '2026-12-23' })).toBe('rescan');
		expect(nextStepOf({ ...base, canPlan: true })).toBe('make-plan');
		expect(nextStepOf({ ...base, dueOn: '2026-12-23' })).toBe('task-later');
		expect(nextStepOf(base)).toBeNull();
	});

	it('never says that a crop is healthy', () => {
		expect(healthStat(undefined).label).toBe('Chưa quét');
		expect(healthStat(sick('HIGH'))).toMatchObject({ label: 'Bệnh nặng', sick: true });
		expect(healthStat(sick(null))).toMatchObject({ label: 'Có bệnh', sick: true });
		expect(healthStat(sick(null, { primaryCandidate: null })).label).toBe('Chưa rõ');
		const cases = [sick('LOW', { unitId: null, siteId: 's2' }), sick('HIGH')];
		const health = { cases } as never;
		expect(latestCaseOf(health, unit('u1', 's1'))).toBe(cases[1]);
		expect(latestCaseOf(health, unit('u3', 's2'))).toBe(cases[0]);
		expect(latestCaseOf(health, unit('u2', 's1'))).toBeUndefined();
	});

	it('counts days and stage dates in Vietnam time', () => {
		expect(growthHeadline(unit('u1', 's1'), growth(), now)).toEqual({
			title: 'Cải ngọt, 12 ngày',
			note: 'Còn 23 ngày',
		});
		expect(growthHeadline(unit('u1', 's1'), growth({ ageDays: -3 }), now).note).toBe(
			'Dự kiến bắt đầu 10/12/2026',
		);
		expect(growthHeadline(unit('u1', 's1'), undefined, now)).toEqual({
			title: 'Cải ngọt',
			note: '',
		});
		expect(growthSteps(growth()).map((item) => `${item.dateLabel} ${item.level}`)).toEqual([
			'10/12 0',
			'16/12 1',
			'Hôm nay 2',
			'28/12 3',
			'03/01 4',
		]);
	});

	it('groups the diary by week and keeps entries without a place everywhere', () => {
		expect(weekLabel('2026-12-20T18:00:00.000Z', now)).toBe('Tuần này'); // Monday 21st
		expect(weekLabel('2026-12-20T10:00:00.000Z', now)).toBe('Tuần trước');
		expect(weekLabel('2026-12-13T10:00:00.000Z', now)).toBe('Trước đó');
		const events = [
			{ id: 'a', unitId: 'u1', siteId: null },
			{ id: 'b', unitId: null, siteId: 's2' },
			{ id: 'c', unitId: null, siteId: null },
		] as FarmRecordEvent[];
		expect(eventsOfSite(events, back).map((event) => event.id)).toEqual(['a', 'c']);
	});

	it('switches place and crop, and sends safety work to the plan', async () => {
		const handlers = {
			onSelectSite: vi.fn(),
			onSelectUnit: vi.fn(),
			onOpen: vi.fn(),
			onCompleteTask: vi.fn(),
			onMakePlan: vi.fn(),
			onDeclareGarden: vi.fn(),
		};
		const { getByRole } = render(GardenOverview, {
			profile: profile({
				plan: {
					tasks: [
						{
							id: 't',
							unitId: 'u1',
							title: 'Phun thuốc gốc đồng',
							code: 'spray',
							status: 'OVERDUE',
							dueOn: '2020-01-01',
							safetyRequired: true,
						},
					],
				},
			}),
			site: back,
			unit: back.units[0],
			userName: 'Cảnh',
			locationLabel: 'Đông Anh',
			...handlers,
		});
		await fireEvent.click(getByRole('button', { name: 'Ruộng' }));
		expect(handlers.onSelectSite).toHaveBeenCalledWith(field);
		const title = getByRole('heading', { level: 2 });
		await fireEvent.touchStart(title, { touches: [{ clientX: 300, clientY: 400 }] });
		await fireEvent.touchEnd(title, { changedTouches: [{ clientX: 180, clientY: 410 }] });
		expect(handlers.onSelectSite).toHaveBeenCalledTimes(2);
		await fireEvent.click(getByRole('button', { name: 'Rau muống' }));
		expect(handlers.onSelectUnit).toHaveBeenCalledWith(back.units[1]);
		// Work that needs a safety check cannot be ticked off from here.
		await fireEvent.click(getByRole('button', { name: 'Xem việc: Phun thuốc gốc đồng' }));
		expect(handlers.onOpen).toHaveBeenCalledWith('plan');
		expect(handlers.onCompleteTask).not.toHaveBeenCalled();
	});
});
