import type { TaskAction, TaskStatus, TodayTask } from '#lib/features/farm';
import type {
	CareTaskActionState,
	CareTaskApiItem,
	CareTodayResponse,
	HouseholdRecord,
	WeatherCurrentResponse,
} from '#lib/kernel/api';
import { formatDateLabel, formatWeekdayLabel } from '#lib/utils/time';
import { homeCopy, locationCatalog, weatherImpactSeverityLabels } from './constants';
import type { WeatherPosition, WeatherPositionState } from './weather-location';

export interface WeatherMetric {
	label: string;
	value: string;
}

export interface WeatherForecastItem {
	day: string;
	temp: string;
	note: string;
	kind: 'sun' | 'rain' | 'cold';
}

export interface WeatherDailyForecast {
	day: string;
	weekday: string;
	date: string;
	high: string;
	low: string;
	rain: string;
	rainProbability: string;
	condition: string;
	hasRain: boolean;
	rainDetail: string;
	kind: 'sun' | 'rain' | 'cold';
}

export interface WeatherAlertView {
	alertId: string;
	title: string;
	message: string;
	severity: string;
}

export interface WeatherImpactView {
	code: string;
	severity: string;
	severityLabel: string;
	description: string;
	recommendation: string;
	unitId: string | null;
	unitLabel: string;
	speciesLabel: string | null;
	policyVersion: string;
}

export interface WeatherUnitImpactGroup {
	unitId: string;
	unitLabel: string;
	impacts: WeatherImpactView[];
}

export interface WeatherWarning {
	title: string;
	description: string;
	recommendation: string | null;
}

export interface WeatherView {
	available: boolean;
	locationLabel: string;
	temp: string;
	summary: string;
	hasForecast: boolean;
	forecast: WeatherForecastItem[];
	daily: WeatherDailyForecast[];
	metrics: WeatherMetric[];
	alerts: WeatherAlertView[];
	primaryAlert: WeatherAlertView | null;
	impactPolicyVersion: string | null;
	impacts: WeatherImpactView[];
	genericImpacts: WeatherImpactView[];
	unitImpactGroups: WeatherUnitImpactGroup[];
	affectedUnitCount: number;
	missingDataNote: string | null;
	updatedAtLabel: string;
	sourceLabel: string;
}

export type CareGroupKey = 'today' | 'tomorrow' | 'overdue';

/** API care task mapped onto TodayTask for the read-only farm task components. */
export interface CareTaskView extends TodayTask {
	dueDate: string;
	dueTime: string | null;
	instructions: string | null;
	safetyRequired: boolean;
	actions: CareTaskActionState;
	version: number;
	rawStatus: string;
}

export interface CareGroupView {
	key: CareGroupKey;
	title: string;
	tasks: CareTaskView[];
}

export interface CareTodayView {
	dateLabel: string;
	groups: CareGroupView[];
	total: number;
	tasksById: Record<string, CareTaskView>;
}

function numberValue(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatNumber(value: number): string {
	return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function fieldLabel(code: string | undefined, fallback: string): string {
	if (!code) return fallback;
	const provinces = locationCatalog.provinces as Record<string, string>;
	const communes = locationCatalog.communes as Record<string, string>;
	return provinces[code] ?? communes[code] ?? code;
}

/** Resolve seed/admin codes to a readable location label; falls back to codes. */
export function resolveLocationLabel(
	provinceCode?: string | null,
	communeCode?: string | null,
): string {
	const province = fieldLabel(provinceCode ?? undefined, '');
	const commune = fieldLabel(communeCode ?? undefined, '');
	if (province && commune) return `${commune}, ${province}`;
	return province || commune || homeCopy.locationFallback;
}

export function householdLocationLabel(
	household: Pick<HouseholdRecord, 'provinceCode' | 'communeCode'> | null | undefined,
): string {
	if (!household) return homeCopy.locationFallback;
	return resolveLocationLabel(household.provinceCode, household.communeCode);
}

export interface WeatherLocationPresentation {
	label: string;
	usingDevicePosition: boolean;
	failureNote: string | null;
}

function formatPosition(position: WeatherPosition): string {
	return `${position.latitude.toFixed(2)}, ${position.longitude.toFixed(2)}`;
}

/** Label + fallback note for the header and weather screen location source. */
export function weatherLocationPresentation(
	household: Pick<HouseholdRecord, 'provinceCode' | 'communeCode'> | null | undefined,
	state: WeatherPositionState | null | undefined,
	pending = false,
	placeName: string | null = null,
): WeatherLocationPresentation {
	const householdLabel = householdLocationLabel(household);
	if (state?.position) {
		const prefix =
			state.source === 'cached' ? homeCopy.weatherLastKnownLocation : homeCopy.weatherGpsLocation;
		return {
			label: placeName ?? `${prefix} (${formatPosition(state.position)})`,
			usingDevicePosition: true,
			failureNote: state.failure ? homeCopy.weatherGpsUsingLastKnown : null,
		};
	}
	if (pending) {
		return { label: homeCopy.weatherLocating, usingDevicePosition: false, failureNote: null };
	}
	if (state?.failure) {
		return {
			label: `${householdLabel} (${homeCopy.weatherHouseholdPositionTag})`,
			usingDevicePosition: false,
			failureNote: homeCopy.weatherGpsUnavailable,
		};
	}
	return { label: householdLabel, usingDevicePosition: false, failureNote: null };
}

export function weatherWarning(view: WeatherView | null): WeatherWarning | null {
	if (!view) return null;
	if (view.primaryAlert) {
		return {
			title: view.primaryAlert.title,
			description: view.primaryAlert.message,
			recommendation: null,
		};
	}
	const impact = view.genericImpacts[0] ?? view.impacts[0];
	if (!impact) return null;
	return {
		title: impact.severityLabel,
		description: impact.description,
		recommendation: impact.recommendation || null,
	};
}

function dateDisplayParts(value: string): { weekday: string; date: string } {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
	if (!match) return { weekday: '', date: '' };
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const weekdayLabels = [
		'Chủ Nhật',
		'Thứ Hai',
		'Thứ Ba',
		'Thứ Tư',
		'Thứ Năm',
		'Thứ Sáu',
		'Thứ Bảy',
	];
	const weekday = weekdayLabels[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? '';
	return { weekday, date: `${match[3]}/${match[2]}` };
}

function weatherSourceLabel(source: string): string {
	switch (source.toLowerCase()) {
		case 'open-meteo':
			return 'Open-Meteo';
		case 'local-weather':
			return 'NomoGreen';
		default:
			return source;
	}
}

function updateTimeLabel(value: string | undefined): string {
	if (!value) return '';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '';
	return new Intl.DateTimeFormat('vi-VN', {
		timeZone: 'Asia/Ho_Chi_Minh',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
	}).format(date);
}

export function weatherImpactSeverityLabel(severity: string): string {
	const normalized = severity.trim().toUpperCase();
	return weatherImpactSeverityLabels[normalized] ?? severity;
}

function weatherImpactViews(response: WeatherCurrentResponse): {
	impacts: WeatherImpactView[];
	genericImpacts: WeatherImpactView[];
	unitImpactGroups: WeatherUnitImpactGroup[];
	affectedUnitCount: number;
	impactPolicyVersion: string | null;
	missingDataNote: string | null;
} {
	const impacts: WeatherImpactView[] = (response.impacts ?? []).map((impact) => {
		const speciesLabel = impact.speciesLabel?.trim() || null;
		const unitId = impact.unitId ?? null;
		return {
			code: impact.code,
			severity: impact.severity,
			severityLabel: weatherImpactSeverityLabel(impact.severity),
			description: impact.description,
			recommendation: impact.recommendation,
			unitId,
			unitLabel:
				unitId === null
					? homeCopy.weatherImpactGenericLabel
					: (speciesLabel ?? homeCopy.weatherImpactUnitFallback),
			speciesLabel,
			policyVersion: impact.policyVersion,
		};
	});
	const genericImpacts = impacts.filter((impact) => impact.unitId === null);
	const groupById = new Map<string, WeatherUnitImpactGroup>();
	for (const impact of impacts) {
		if (!impact.unitId) continue;
		const existing = groupById.get(impact.unitId);
		if (existing) {
			existing.impacts.push(impact);
		} else {
			groupById.set(impact.unitId, {
				unitId: impact.unitId,
				unitLabel: impact.unitLabel,
				impacts: [impact],
			});
		}
	}
	const unitImpactGroups = [...groupById.values()];
	const missingCount = Array.isArray(response.missingData) ? response.missingData.length : 0;
	return {
		impacts,
		genericImpacts,
		unitImpactGroups,
		affectedUnitCount: response.affectedUnitIds?.length ?? unitImpactGroups.length,
		impactPolicyVersion: response.policyVersion ?? impacts[0]?.policyVersion ?? null,
		missingDataNote: missingCount > 0 ? homeCopy.weatherImpactMissingData(missingCount) : null,
	};
}

export function weatherViewModel(response: WeatherCurrentResponse): WeatherView {
	const alerts: WeatherAlertView[] = (response.alerts ?? []).map((alert) => ({
		alertId: alert.alertId,
		title: alert.title,
		message: alert.message,
		severity: alert.severity,
	}));
	const impactView = weatherImpactViews(response);
	const locationLabel = resolveLocationLabel(
		response.location?.provinceCode,
		response.location?.communeCode,
	);
	const snapshot = response.snapshot;
	if (!response.available || !snapshot) {
		return {
			available: false,
			locationLabel,
			temp: '',
			summary: homeCopy.weatherUnavailable,
			hasForecast: false,
			forecast: [],
			daily: [],
			metrics: [],
			alerts,
			primaryAlert: alerts[0] ?? null,
			...impactView,
			updatedAtLabel: '',
			sourceLabel: '',
		};
	}

	const current = snapshot.current ?? {};
	const temperature = numberValue(current.temperature_2m);
	const humidity = numberValue(current.relative_humidity_2m);
	const precipitation = numberValue(current.precipitation);
	const wind = numberValue(current.wind_speed_10m);

	const summaryParts: string[] = [];
	if (humidity !== null) summaryParts.push(`Độ ẩm ${formatNumber(humidity)}%`);
	if (wind !== null) summaryParts.push(`Gió ${formatNumber(wind)} km/h`);

	const metrics: WeatherMetric[] = [];
	if (humidity !== null) {
		metrics.push({ label: homeCopy.weatherMetrics.humidity, value: `${formatNumber(humidity)}%` });
	}
	if (wind !== null) {
		metrics.push({ label: homeCopy.weatherMetrics.wind, value: `${formatNumber(wind)} km/h` });
	}
	if (precipitation !== null) {
		metrics.push({
			label: homeCopy.weatherMetrics.rain,
			value: `${formatNumber(precipitation)} mm`,
		});
	}

	const daily = Array.isArray(snapshot.daily) ? snapshot.daily : [];
	const rainProbabilityByDate = new Map<string, number>();
	const hourly = Array.isArray(snapshot.hourly) ? snapshot.hourly : [];
	for (const raw of hourly) {
		if (!raw || typeof raw !== 'object') continue;
		const item = raw as Record<string, unknown>;
		const time = typeof item.time === 'string' ? item.time : '';
		const date = time.slice(0, 10);
		const probability = numberValue(item.precipitation_probability);
		if (!date || probability === null) continue;
		const current = rainProbabilityByDate.get(date);
		if (current === undefined || probability > current) {
			rainProbabilityByDate.set(date, probability);
		}
	}

	const forecast: WeatherForecastItem[] = [];
	const dailyForecast: WeatherDailyForecast[] = [];
	for (const [index, raw] of daily.slice(0, 7).entries()) {
		if (!raw || typeof raw !== 'object') continue;
		const item = raw as Record<string, unknown>;
		const time = typeof item.time === 'string' ? item.time : '';
		const max = numberValue(item.temperature_2m_max);
		const min = numberValue(item.temperature_2m_min);
		const rain = numberValue(item.precipitation_sum);
		if (max === null && min === null) continue;
		const temp =
			max !== null && min !== null
				? `${formatNumber(max)}°/${formatNumber(min)}°`
				: `${formatNumber((max ?? min) as number)}°`;
		const kind: WeatherForecastItem['kind'] =
			rain !== null && rain >= 1 ? 'rain' : min !== null && min < 18 ? 'cold' : 'sun';
		const note = rain !== null ? `Mưa ${formatNumber(rain)} mm` : homeCopy.weatherMetrics.noRain;
		if (index < 3) {
			forecast.push({
				day: formatDateLabel(time) || formatWeekdayLabel(time),
				temp,
				note,
				kind,
			});
		}
		const { weekday, date } = dateDisplayParts(time);
		const probability = rainProbabilityByDate.get(time.slice(0, 10));
		const rainText = rain !== null ? `${formatNumber(rain)} mm` : '--';
		const hasRain = rain !== null && rain > 0;
		const isCold = min !== null && min < 18;
		const rainProbability = probability !== undefined ? `${Math.round(probability)}%` : '--%';
		dailyForecast.push({
			day: index === 0 ? 'Hôm nay' : weekday || formatDateLabel(time) || '--',
			weekday,
			date,
			high: max !== null ? `${Math.round(max)}°` : '--',
			low: min !== null ? `${Math.round(min)}°` : '--',
			rain: rainText,
			rainProbability,
			condition: isCold ? 'Trời rét' : hasRain ? 'Có mưa' : 'Khô ráo',
			hasRain,
			rainDetail: hasRain
				? `Mưa ${rainText} · ${rainProbability}`
				: probability === 0
					? 'Không mưa'
					: `Khả năng mưa ${rainProbability}`,
			kind,
		});
	}

	const source = typeof snapshot.source === 'string' ? snapshot.source : '';
	return {
		available: true,
		locationLabel,
		temp: temperature !== null ? `${formatNumber(temperature)}°C` : '--°C',
		summary: summaryParts.join(' · ') || source || homeCopy.weatherSummaryFallback,
		hasForecast: forecast.length > 0,
		forecast,
		daily: dailyForecast,
		metrics: metrics.slice(0, 3),
		alerts,
		primaryAlert: alerts[0] ?? null,
		...impactView,
		updatedAtLabel: updateTimeLabel(snapshot.observedAt || snapshot.fetchedAt),
		sourceLabel: source ? weatherSourceLabel(source) : '',
	};
}

const careActionByTaskType: Record<string, TaskAction> = {
	watering: 'water',
	water: 'water',
	fertilize: 'fertilize',
	fertilizing: 'fertilize',
	spray: 'spray',
	spraying: 'spray',
	medicine: 'medicine',
	vaccine: 'vaccine',
	vaccination: 'vaccine',
	feed: 'feed',
	feeding: 'feed',
	harvest: 'harvest',
	egg: 'egg',
	egg_collection: 'egg',
	weigh: 'weigh',
	weighing: 'weigh',
};

/** Format a backend `YYYY-MM-DD` date without timezone shifts. */
export function formatCareDate(value: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
	if (!match) return value;
	return `${match[3]}/${match[2]}/${match[1]}`;
}

function careTaskStatus(task: CareTaskApiItem, groupKey: CareGroupKey): TaskStatus {
	if (task.status === 'DONE') return 'done';
	if (task.status === 'SKIPPED' || task.status === 'CANCELLED') return 'skipped';
	if (groupKey === 'overdue' || task.status === 'OVERDUE') return 'overdue';
	return 'pending';
}

function careTargetName(task: CareTaskApiItem): string | undefined {
	const parts = [task.unit?.speciesLabel, task.unit?.siteName]
		.map((part) => part?.trim())
		.filter((part): part is string => Boolean(part));
	return parts.length > 0 ? parts.join(' · ') : undefined;
}

export function careTaskViewModel(task: CareTaskApiItem, groupKey: CareGroupKey): CareTaskView {
	const safetyRequired = task.safetyRequired === true || task.actions?.safetyFlowRequired === true;
	const dueTime = task.dueTime?.trim() || null;
	const timeLabel =
		groupKey === 'overdue'
			? `${formatCareDate(task.dueDate)} · ${dueTime ?? homeCopy.careNoTime}`
			: (dueTime ?? homeCopy.careNoTime);
	const action = careActionByTaskType[task.taskType.trim().toLowerCase()];
	return {
		id: task.id,
		timeLabel,
		title: task.title,
		action,
		targetName: careTargetName(task),
		note: task.instructions?.trim() || undefined,
		status: careTaskStatus(task, groupKey),
		requiresAiCheck: safetyRequired,
		dueDate: task.dueDate,
		dueTime,
		instructions: task.instructions?.trim() || null,
		safetyRequired,
		actions: {
			...(task.actions ?? {
				action: 'NONE',
				canComplete: false,
				canSkip: false,
				canReschedule: false,
				safetyFlowRequired: false,
				safetyFlowIntent: null,
			}),
			canComplete: task.actions?.canComplete === true && !safetyRequired,
		},
		version: task.version,
		rawStatus: task.status,
	};
}

export function careTodayViewModel(response: CareTodayResponse): CareTodayView {
	const groups: CareGroupView[] = [
		{
			key: 'today',
			title: homeCopy.careGroupToday,
			tasks: (response.today ?? []).map((task) => careTaskViewModel(task, 'today')),
		},
		{
			key: 'tomorrow',
			title: homeCopy.careGroupTomorrow,
			tasks: (response.tomorrow ?? []).map((task) => careTaskViewModel(task, 'tomorrow')),
		},
		{
			key: 'overdue',
			title: homeCopy.careGroupOverdue,
			tasks: (response.overdue ?? []).map((task) => careTaskViewModel(task, 'overdue')),
		},
	];
	const tasks = groups.flatMap((group) => group.tasks);
	return {
		dateLabel: formatCareDate(response.date ?? ''),
		groups,
		total: tasks.length,
		tasksById: Object.fromEntries(tasks.map((task) => [task.id, task])),
	};
}

export function careStatusLabel(status: TaskStatus): string {
	if (status === 'done') return homeCopy.careStatusDone;
	if (status === 'skipped') return homeCopy.careStatusSkipped;
	if (status === 'overdue') return homeCopy.careStatusOverdue;
	return homeCopy.careStatusPending;
}
