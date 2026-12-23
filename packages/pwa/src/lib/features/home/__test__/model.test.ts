import { describe, expect, it } from 'vitest';
import type { CareTaskApiItem, CareTodayResponse, WeatherCurrentResponse } from '#lib/kernel/api';
import {
	careStatusLabel,
	careTaskViewModel,
	careTodayViewModel,
	formatCareDate,
	householdLocationLabel,
	resolveLocationLabel,
	weatherImpactSeverityLabel,
	weatherLocationPresentation,
	weatherViewModel,
	weatherWarning,
} from '../model';

const weatherSeed: WeatherCurrentResponse = {
	available: true,
	location: { provinceCode: '01', communeCode: '00004' },
	snapshot: {
		snapshotId: 'snap-1',
		location: { provinceCode: '01', communeCode: '00004' },
		observedAt: '2026-12-17T00:00:00.000Z',
		validFrom: '2026-12-17T00:00:00.000Z',
		validUntil: '2026-12-17T06:00:00.000Z',
		current: {
			temperature_2m: 24.5,
			relative_humidity_2m: 78,
			precipitation: 0.2,
			wind_speed_10m: 6.1,
		},
		hourly: [],
		daily: [],
		source: 'seed-demo',
		fetchedAt: '2026-12-17T00:00:00.000Z',
	},
	alerts: [
		{
			alertId: 'alert-1',
			type: 'HEAVY_RAIN',
			severity: 'WARNING',
			title: 'Mưa lớn tại Hà Nội',
			message: 'Kiểm tra rãnh thoát nước.',
			validFrom: '2026-12-17T00:00:00.000Z',
			validTo: '2026-12-18T00:00:00.000Z',
			source: 'seed-demo',
			status: 'ACTIVE',
		},
	],
};

describe('home model', () => {
	it('maps household location codes to readable labels and falls back to codes', () => {
		expect(resolveLocationLabel('01', '00004')).toBe('Ba Đình, Hà Nội');
		expect(householdLocationLabel({ provinceCode: '79', communeCode: '26743' })).toBe(
			'Bến Thành, Hồ Chí Minh',
		);
		expect(resolveLocationLabel('48', '20194')).toBe('Hải Vân, Đà Nẵng');
		expect(resolveLocationLabel('92', '31168')).toBe('Bình Thuỷ, Cần Thơ');
		expect(resolveLocationLabel('01', '00001')).toBe('00001, Hà Nội');
		expect(resolveLocationLabel('99', '99999')).toBe('99999, 99');
		expect(householdLocationLabel(null)).toBe('Địa bàn của hộ');
	});

	it('labels whether weather uses GPS, the last point, or the household location', () => {
		const household = { provinceCode: '01', communeCode: '00004' };
		const device = weatherLocationPresentation(household, {
			position: { latitude: 21.03, longitude: 105.8 },
			source: 'device',
			failure: null,
		});
		expect(device).toEqual({
			label: 'Vị trí hiện tại (21.03, 105.80)',
			usingDevicePosition: true,
			failureNote: null,
		});

		expect(
			weatherLocationPresentation(
				household,
				{ position: { latitude: 20.99, longitude: 105.78 }, source: 'device', failure: null },
				false,
				'Phường Đại Mỗ, Hà Nội',
			).label,
		).toBe('Phường Đại Mỗ, Hà Nội');

		const cached = weatherLocationPresentation(household, {
			position: { latitude: 21.03, longitude: 105.8 },
			source: 'cached',
			failure: 'denied',
		});
		expect(cached).toMatchObject({
			label: 'Vị trí gần nhất (21.03, 105.80)',
			usingDevicePosition: true,
			failureNote: 'Chưa lấy được GPS, đang dùng vị trí gần nhất.',
		});

		const fallback = weatherLocationPresentation(household, {
			position: null,
			source: null,
			failure: 'denied',
		});
		expect(fallback).toEqual({
			label: 'Ba Đình, Hà Nội (vị trí hộ)',
			usingDevicePosition: false,
			failureNote: 'Chưa lấy được GPS, đang dùng địa bàn của hộ.',
		});

		expect(weatherLocationPresentation(household, undefined, true).label).toBe('Đang lấy vị trí…');
	});

	it('maps weather snapshot and alert from API without static forecast data', () => {
		const view = weatherViewModel(weatherSeed);
		expect(view.available).toBe(true);
		expect(view.temp).toBe('24.5°C');
		expect(view.locationLabel).toBe('Ba Đình, Hà Nội');
		expect(view.summary).toContain('Độ ẩm 78%');
		expect(view.summary).toContain('Gió 6.1 km/h');
		expect(view.hasForecast).toBe(false);
		expect(view.metrics.map((item) => item.value)).toEqual(['78%', '6.1 km/h', '0.2 mm']);
		expect(view.primaryAlert?.title).toBe('Mưa lớn tại Hà Nội');
	});

	it('maps daily forecast rows when backend returns them', () => {
		const snapshot = weatherSeed.snapshot;
		if (!snapshot) throw new Error('missing seed snapshot');
		const view = weatherViewModel({
			...weatherSeed,
			snapshot: {
				...snapshot,
				hourly: [
					{ time: '2026-12-17T00:00', temperature_2m: 24, precipitation_probability: 20 },
					{ time: '2026-12-17T12:00', temperature_2m: 27, precipitation_probability: 60 },
					{ time: '2026-12-18T06:00', temperature_2m: 17, precipitation_probability: 5 },
				],
				daily: [
					{
						time: '2026-12-17',
						temperature_2m_max: 27,
						temperature_2m_min: 20,
						precipitation_sum: 4,
					},
					{
						time: '2026-12-18',
						temperature_2m_max: 18.6,
						temperature_2m_min: 15.2,
						precipitation_sum: 0.7,
					},
				],
			},
		});
		expect(view.hasForecast).toBe(true);
		expect(view.forecast).toHaveLength(2);
		expect(view.forecast[0]).toMatchObject({ temp: '27°/20°', kind: 'rain' });
		expect(view.forecast[1].kind).toBe('cold');
		expect(view.daily).toEqual([
			expect.objectContaining({
				day: 'Hôm nay',
				weekday: 'Thứ Năm',
				date: '17/12',
				high: '27°',
				low: '20°',
				rain: '4 mm',
				rainProbability: '60%',
				condition: 'Có mưa',
				rainDetail: 'Mưa 4 mm · 60%',
			}),
			expect.objectContaining({
				day: 'Thứ Sáu',
				weekday: 'Thứ Sáu',
				date: '18/12',
				high: '19°',
				low: '15°',
				rainProbability: '5%',
				condition: 'Trời rét',
				rainDetail: 'Mưa 0.7 mm · 5%',
			}),
		]);
		expect(view.updatedAtLabel).toBe('07:00');
	});

	it('maps weather impacts generic and per-unit groups with fallback labels', () => {
		const view = weatherViewModel({
			...weatherSeed,
			policyVersion: 'weather-impact.v1',
			affectedUnitIds: ['unit-1', 'unit-2'],
			impacts: [
				{
					code: 'HEAVY_RAIN.GENERIC',
					severity: 'WARNING',
					signal: 'HEAVY_RAIN',
					description: 'Mưa lớn có thể gây ngập úng cục bộ.',
					recommendation: 'Kiểm tra rãnh thoát nước và lùi hoạt động ngoài trời.',
					action: 'POSTPONE_OUTDOOR',
					policyVersion: 'weather-impact.v1',
					unitId: null,
				},
				{
					code: 'HEAVY_RAIN.CROP.LEAFY',
					severity: 'SEVERE',
					signal: 'HEAVY_RAIN',
					description: 'Mưa lớn dễ làm dập lá rau ăn lá.',
					recommendation: 'Che phủ luống và tạm hoãn tưới/bón phân.',
					action: 'COVER_PLANTS',
					policyVersion: 'weather-impact.v1',
					unitId: 'unit-1',
					domain: 'CROP',
					speciesId: 'CROP_CABBAGE_SWEET',
					speciesLabel: 'Cải ngọt',
					lifecycle: 'SEEDLING',
				},
				{
					code: 'HEAVY_RAIN.CROP.GENERIC',
					severity: 'WARNING',
					signal: 'HEAVY_RAIN',
					description: 'Mưa lớn có thể gây ngập úng cây trồng.',
					recommendation: 'Kiểm tra thoát nước vườn.',
					action: 'CHECK_DRAINAGE',
					policyVersion: 'weather-impact.v1',
					unitId: 'unit-2',
					domain: 'CROP',
				},
			],
			missingData: [{ unitId: 'unit-2', fields: ['speciesId'] }],
		});
		expect(view.impacts).toHaveLength(3);
		expect(view.impactPolicyVersion).toBe('weather-impact.v1');
		expect(view.affectedUnitCount).toBe(2);
		expect(view.genericImpacts).toHaveLength(1);
		expect(view.genericImpacts[0]).toMatchObject({
			unitLabel: 'Toàn hộ',
			severityLabel: 'Cảnh báo',
		});
		expect(view.unitImpactGroups).toHaveLength(2);
		expect(view.unitImpactGroups[0]).toMatchObject({
			unitId: 'unit-1',
			unitLabel: 'Cải ngọt',
			impacts: [{ severityLabel: 'Nghiêm trọng' }],
		});
		expect(view.unitImpactGroups[1]).toMatchObject({
			unitId: 'unit-2',
			unitLabel: 'Đơn vị chưa rõ loài',
		});
		expect(view.missingDataNote).toBe('Thiếu dữ liệu loài cho 1 đơn vị.');
		expect(weatherImpactSeverityLabel('SEVERE')).toBe('Nghiêm trọng');
	});

	it('uses a weather alert first and falls back to the top impact for the warning banner', () => {
		expect(weatherWarning(weatherViewModel(weatherSeed))).toEqual({
			title: 'Mưa lớn tại Hà Nội',
			description: 'Kiểm tra rãnh thoát nước.',
			recommendation: null,
		});
		const view = weatherViewModel({
			...weatherSeed,
			alerts: [],
			impacts: [
				{
					code: 'COLD.GENERIC',
					severity: 'WATCH',
					signal: 'COLD',
					description: 'Rét đậm có thể ảnh hưởng sinh trưởng cây trồng.',
					recommendation: 'Che giữ ấm và lùi hoạt động ngoài trời.',
					action: 'POSTPONE_OUTDOOR',
					policyVersion: 'weather-impact.v1',
					unitId: null,
				},
			],
		});
		expect(weatherWarning(view)).toEqual({
			title: 'Theo dõi',
			description: 'Rét đậm có thể ảnh hưởng sinh trưởng cây trồng.',
			recommendation: 'Che giữ ấm và lùi hoạt động ngoài trời.',
		});
	});

	it('defaults impacts to empty when the API omits additive fields', () => {
		const view = weatherViewModel(weatherSeed);
		expect(view.impacts).toEqual([]);
		expect(view.genericImpacts).toEqual([]);
		expect(view.unitImpactGroups).toEqual([]);
		expect(view.impactPolicyVersion).toBeNull();
		expect(view.missingDataNote).toBeNull();
	});

	it('maps unavailable weather to an explicit empty view but keeps alerts', () => {
		const view = weatherViewModel({
			available: false,
			reason: 'WEATHER_UNAVAILABLE',
			location: { provinceCode: '01', communeCode: '00004' },
			alerts: weatherSeed.alerts,
		});
		expect(view.available).toBe(false);
		expect(view.temp).toBe('');
		expect(view.summary).toBe('Chưa cập nhật được thời tiết cho địa bàn này.');
		expect(view.primaryAlert?.title).toBe('Mưa lớn tại Hà Nội');
	});
});

describe('home care model', () => {
	const taskBase: CareTaskApiItem = {
		id: 'task-1',
		taskId: 'task-1',
		planId: 'plan-1',
		unitId: 'unit-1',
		title: 'Tưới nước',
		taskType: 'watering',
		instructions: 'Tưới đều mặt luống.',
		dueDate: '2026-12-18',
		dueTime: '07:00',
		status: 'PENDING',
		safetyRequired: false,
		completedEventId: null,
		completedAt: null,
		skippedReason: null,
		version: 1,
		actions: {
			action: 'COMPLETE',
			canComplete: true,
			canSkip: true,
			canReschedule: true,
			safetyFlowRequired: false,
			safetyFlowIntent: null,
		},
		unit: {
			id: 'unit-1',
			speciesId: 'CROP_CABBAGE_SWEET',
			speciesLabel: 'Cải ngọt',
			siteId: 'site-1',
			siteName: 'Luống 1',
		},
		plan: {
			id: 'plan-1',
			status: 'ACTIVE',
			unitId: 'unit-1',
			templateId: 'tpl-1',
			templateVersion: 1,
			startDate: '2026-12-18',
		},
		createdAt: '2026-12-18T00:00:00.000Z',
		updatedAt: '2026-12-18T00:00:00.000Z',
	};

	it('groups tasks into Hôm nay / Ngày mai / Quá hạn using backend VN buckets', () => {
		const overdue: CareTaskApiItem = {
			...taskBase,
			id: 'task-overdue',
			title: 'Phun phòng sâu bệnh',
			taskType: 'spray',
			dueDate: '2026-12-17',
			dueTime: null,
			status: 'OVERDUE',
			safetyRequired: true,
			actions: {
				action: 'SAFETY_FLOW',
				canComplete: false,
				canSkip: true,
				canReschedule: true,
				safetyFlowRequired: true,
				safetyFlowIntent: 'record_input_application',
			},
		};
		const tomorrow: CareTaskApiItem = {
			...taskBase,
			id: 'task-tomorrow',
			title: 'Kiểm tra cây sau trồng',
			taskType: 'check',
			dueDate: '2026-12-19',
		};
		const response: CareTodayResponse = {
			timezone: 'Asia/Ho_Chi_Minh',
			date: '2026-12-18',
			today: [taskBase],
			tomorrow: [tomorrow],
			overdue: [overdue],
		};

		const view = careTodayViewModel(response);
		expect(view.dateLabel).toBe('18/12/2026');
		expect(view.total).toBe(3);
		expect(view.groups.map((group) => [group.key, group.title, group.tasks.length])).toEqual([
			['today', 'Hôm nay', 1],
			['tomorrow', 'Ngày mai', 1],
			['overdue', 'Quá hạn', 1],
		]);
		const todayTask = view.tasksById['task-1'];
		expect(todayTask).toMatchObject({
			timeLabel: '07:00',
			action: 'water',
			targetName: 'Cải ngọt · Luống 1',
			status: 'pending',
			requiresAiCheck: false,
			dueTime: '07:00',
		});
		const overdueTask = view.tasksById['task-overdue'];
		expect(overdueTask).toMatchObject({
			timeLabel: '17/12/2026 · Cả ngày',
			action: 'spray',
			status: 'overdue',
			safetyRequired: true,
			requiresAiCheck: true,
		});
		expect(overdueTask?.actions.canComplete).toBe(false);
		expect(view.tasksById['task-tomorrow']?.action).toBeUndefined();
	});

	it('maps status/action states and never allows generic complete for safety tasks', () => {
		const safety = careTaskViewModel(
			{
				...taskBase,
				taskType: 'fertilize',
				safetyRequired: true,
				actions: {
					action: 'SAFETY_FLOW',
					canComplete: true,
					canSkip: true,
					canReschedule: true,
					safetyFlowRequired: true,
					safetyFlowIntent: 'record_input_application',
				},
			},
			'today',
		);
		expect(safety.requiresAiCheck).toBe(true);
		expect(safety.actions.canComplete).toBe(false);
		expect(safety.actions.action).toBe('SAFETY_FLOW');
		expect(careStatusLabel('done')).toBe('Đã làm');
		expect(careStatusLabel('skipped')).toBe('Đã bỏ qua');
		expect(careStatusLabel('overdue')).toBe('Quá hạn');
		expect(careStatusLabel('pending')).toBe('Chưa làm');
		expect(formatCareDate('2026-12-08')).toBe('08/12/2026');
		expect(formatCareDate('not-a-date')).toBe('not-a-date');
	});

	it('returns empty groups and zero total for an empty care response', () => {
		const view = careTodayViewModel({
			timezone: 'Asia/Ho_Chi_Minh',
			date: '2026-12-18',
			today: [],
			tomorrow: [],
			overdue: [],
		});
		expect(view.total).toBe(0);
		expect(view.groups.every((group) => group.tasks.length === 0)).toBe(true);
		expect(view.tasksById).toEqual({});
	});
});
