import type { SelectOption } from '#lib/components';
import type { SafetyWindowData } from '#lib/features/safety';
import type {
	CareTaskApiItem,
	DiagnosisHealthCase,
	DiagnosisHealthView,
	FarmHarvestRecord,
	FarmProfileFarm,
	FarmProfilePlanTask,
	FarmProfileProvenanceEntry,
	FarmProfileSite,
	FarmProfileUnit,
	FarmRecordEvent,
	PatchFarmProfileRequest,
	PatchFarmSiteRequest,
	PatchProductionUnitRequest,
} from '#lib/kernel/api';
import { sensitiveGroupLabel } from '#lib/kernel/household-profile';
import { parseVietnameseNumber, toNumberInput } from '#lib/utils/number';
import { productionProfileCopy } from './constants';
import type {
	LogEntry,
	LogEventKind,
	LogSource,
	ProductionUnitData,
	ProductionUnitKind,
	TaskAction,
	TaskStatus,
	TodayTask,
} from './types';

export type BadgeTone = 'safe' | 'warn' | 'danger' | 'info' | 'neutral';

export interface ProfileFormValues {
	displayName: string;
	areaM2: string;
	purpose: string;
	soilType: string;
	soilNotes: string;
	baselineInputNote: string;
	expectedStartAt: string;
	waterSource: string;
}

export interface UnitFormValues {
	speciesLabel: string;
	speciesId: string;
	domain: string;
	variety: string;
	purpose: string;
	plantingMethod: string;
	startDate: string;
	areaM2: string;
	plantCount: string;
	stockCount: string;
	status: string;
}

export interface SiteFormValues {
	name: string;
	type: string;
	areaM2: string;
	status: string;
}

export type FormErrors<T> = Partial<Record<keyof T, string>>;

export interface FormPatchResult<TValues, TPayload> {
	errors: FormErrors<TValues>;
	payload: TPayload | null;
}

const unitDomainOptions: SelectOption[] = Object.entries(
	productionProfileCopy.forms.unitDomainLabels,
).map(([value, label]) => ({ value, label }));

const unitStatusOptions: SelectOption[] = [
	{ value: 'ACTIVE', label: productionProfileCopy.forms.unitStatusLabels.ACTIVE },
	{ value: 'HARVESTED', label: productionProfileCopy.forms.unitStatusLabels.HARVESTED },
	{ value: 'CLOSED', label: productionProfileCopy.forms.unitStatusLabels.CLOSED },
];

const siteTypeOptions: SelectOption[] = Object.entries(
	productionProfileCopy.care.siteTypeLabels,
).map(([value, label]) => ({ value, label }));

const siteStatusOptions: SelectOption[] = Object.entries(
	productionProfileCopy.forms.siteStatusLabels,
).map(([value, label]) => ({ value, label }));

export const profileFormOptions = {
	unitDomain: unitDomainOptions,
	unitStatus: unitStatusOptions,
	siteType: siteTypeOptions,
	siteStatus: siteStatusOptions,
};

export function profileToForm(farm: FarmProfileFarm): ProfileFormValues {
	return {
		displayName: farm.displayName,
		areaM2: toNumberInput(farm.areaM2),
		purpose: farm.purpose ?? '',
		soilType: farm.soilType ?? '',
		soilNotes: farm.soilNotes ?? '',
		baselineInputNote: farm.baselineInputNote ?? '',
		expectedStartAt: farm.expectedStartAt ? farm.expectedStartAt.slice(0, 10) : '',
		waterSource: farm.waterSource ?? '',
	};
}

export function unitToForm(unit: FarmProfileUnit): UnitFormValues {
	return {
		speciesLabel: unit.speciesLabel,
		speciesId: unit.speciesId ?? '',
		domain: unit.domain || 'CROP',
		variety: unit.variety ?? '',
		purpose: unit.purpose ?? '',
		plantingMethod: unit.plantingMethod ?? '',
		startDate: unit.startDate.slice(0, 10),
		areaM2: toNumberInput(unit.areaM2),
		plantCount: toNumberInput(unit.plantCount),
		stockCount: toNumberInput(unit.stockCount),
		status: unit.status,
	};
}

export function siteToForm(site: FarmProfileSite): SiteFormValues {
	return {
		name: site.name,
		type: site.type,
		areaM2: toNumberInput(site.areaM2),
		status: site.status,
	};
}

function isBlank(value: string): boolean {
	return value.trim().length === 0;
}

function parseOptionalPositiveNumber(raw: string): { value: number | null; error?: string } {
	const trimmed = raw.trim();
	if (!trimmed) return { value: null };
	const parsed = parseVietnameseNumber(trimmed);
	if (!Number.isFinite(parsed) || parsed <= 0) {
		return { value: null, error: productionProfileCopy.forms.validation.positiveNumber };
	}
	return { value: parsed };
}

function parseOptionalPositiveInteger(raw: string): { value: number | null; error?: string } {
	const trimmed = raw.trim();
	if (!trimmed) return { value: null };
	const parsed = parseVietnameseNumber(trimmed);
	if (!Number.isInteger(parsed) || parsed <= 0) {
		return { value: null, error: productionProfileCopy.forms.validation.positiveInteger };
	}
	return { value: parsed };
}

function isValidDateString(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [year, month, day] = value.split('-').map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	);
}

function dateToIso(value: string): string {
	return new Date(`${value}T00:00:00.000Z`).toISOString();
}

function checkRequired(
	value: string,
	key: string,
	errors: Record<string, string>,
	max: number,
): void {
	if (isBlank(value)) {
		errors[key] = productionProfileCopy.forms.validation.required;
		return;
	}
	if (value.trim().length > max) {
		errors[key] = productionProfileCopy.forms.validation.tooLong(max);
	}
}

function checkOptionalLength(
	value: string,
	key: string,
	errors: Record<string, string>,
	max: number,
): void {
	if (value.trim().length > max) {
		errors[key] = productionProfileCopy.forms.validation.tooLong(max);
	}
}

function nullableText(value: string): string | null {
	return isBlank(value) ? null : value.trim();
}

export function buildProfilePatch(
	farm: FarmProfileFarm,
	values: ProfileFormValues,
): FormPatchResult<ProfileFormValues, PatchFarmProfileRequest> {
	const errors: FormErrors<ProfileFormValues> = {};
	const initial = profileToForm(farm);
	checkRequired(values.displayName, 'displayName', errors, 160);
	checkOptionalLength(values.purpose, 'purpose', errors, 160);
	checkOptionalLength(values.soilType, 'soilType', errors, 80);
	checkOptionalLength(values.soilNotes, 'soilNotes', errors, 2000);
	checkOptionalLength(values.baselineInputNote, 'baselineInputNote', errors, 2000);
	checkOptionalLength(values.waterSource, 'waterSource', errors, 80);

	const area = parseOptionalPositiveNumber(values.areaM2);
	if (area.error) errors.areaM2 = area.error;

	let expectedStartIso: string | null = null;
	if (!isBlank(values.expectedStartAt)) {
		if (!isValidDateString(values.expectedStartAt)) {
			errors.expectedStartAt = productionProfileCopy.forms.validation.invalidDate;
		} else {
			expectedStartIso = dateToIso(values.expectedStartAt);
		}
	}

	if (Object.keys(errors).length > 0) return { errors, payload: null };

	const patch: PatchFarmProfileRequest = {
		profileVersion: farm.profileVersion,
		source: 'user_text',
	};
	const displayName = values.displayName.trim();
	if (displayName !== (initial.displayName ?? '').trim()) patch.displayName = displayName;
	if (area.value !== farm.areaM2) patch.areaM2 = area.value;
	const purpose = nullableText(values.purpose);
	if (purpose !== farm.purpose) patch.purpose = purpose;
	const soilType = nullableText(values.soilType);
	if (soilType !== farm.soilType) patch.soilType = soilType;
	const soilNotes = nullableText(values.soilNotes);
	if (soilNotes !== farm.soilNotes) patch.soilNotes = soilNotes;
	const baselineInputNote = nullableText(values.baselineInputNote);
	if (baselineInputNote !== farm.baselineInputNote) patch.baselineInputNote = baselineInputNote;
	const currentStart = farm.expectedStartAt ? farm.expectedStartAt.slice(0, 10) : '';
	if (values.expectedStartAt !== currentStart) patch.expectedStartAt = expectedStartIso;
	const waterSource = nullableText(values.waterSource);
	if (waterSource !== farm.waterSource) patch.waterSource = waterSource;

	const changedKeys = Object.keys(patch).filter(
		(key) => key !== 'profileVersion' && key !== 'source',
	);
	return { errors: {}, payload: changedKeys.length > 0 ? patch : null };
}

export function buildUnitPatch(
	unit: FarmProfileUnit,
	values: UnitFormValues,
): FormPatchResult<UnitFormValues, PatchProductionUnitRequest> {
	const errors: FormErrors<UnitFormValues> = {};
	const initial = unitToForm(unit);
	checkRequired(values.speciesLabel, 'speciesLabel', errors, 160);
	checkOptionalLength(values.speciesId, 'speciesId', errors, 80);
	checkOptionalLength(values.variety, 'variety', errors, 160);
	if (!['CROP', 'LIVESTOCK', 'AQUA'].includes(values.domain)) {
		errors.domain = productionProfileCopy.forms.validation.required;
	}
	checkOptionalLength(values.purpose, 'purpose', errors, 80);
	checkOptionalLength(values.plantingMethod, 'plantingMethod', errors, 80);
	if (isBlank(values.startDate)) {
		errors.startDate = productionProfileCopy.forms.validation.required;
	} else if (!isValidDateString(values.startDate)) {
		errors.startDate = productionProfileCopy.forms.validation.invalidDate;
	}
	const area = parseOptionalPositiveNumber(values.areaM2);
	if (area.error) errors.areaM2 = area.error;
	const plantCount = parseOptionalPositiveInteger(values.plantCount);
	if (plantCount.error) errors.plantCount = plantCount.error;
	const stockCount = parseOptionalPositiveInteger(values.stockCount);
	if (stockCount.error) errors.stockCount = stockCount.error;
	if (!['ACTIVE', 'HARVESTED', 'CLOSED'].includes(values.status)) {
		errors.status = productionProfileCopy.forms.validation.required;
	}
	if (Object.keys(errors).length > 0) return { errors, payload: null };

	const patch: PatchProductionUnitRequest = {};
	const speciesLabel = values.speciesLabel.trim();
	if (speciesLabel !== unit.speciesLabel) patch.speciesLabel = speciesLabel;
	const speciesId = nullableText(values.speciesId);
	if (speciesId !== unit.speciesId) patch.speciesId = speciesId;
	if (values.domain !== unit.domain) patch.domain = values.domain;
	const variety = nullableText(values.variety);
	if (variety !== unit.variety) patch.variety = variety;
	const purpose = nullableText(values.purpose);
	if (purpose !== unit.purpose) patch.purpose = purpose;
	const plantingMethod = nullableText(values.plantingMethod);
	if (plantingMethod !== unit.plantingMethod) patch.plantingMethod = plantingMethod;
	if (values.startDate !== initial.startDate) patch.startDate = dateToIso(values.startDate);
	if (area.value !== unit.areaM2) patch.areaM2 = area.value;
	if (values.domain === 'CROP') {
		if (plantCount.value !== unit.plantCount) patch.plantCount = plantCount.value;
	} else if (stockCount.value !== (unit.stockCount ?? null)) {
		patch.stockCount = stockCount.value;
	}
	if (values.status !== unit.status) patch.status = values.status;
	return { errors: {}, payload: Object.keys(patch).length > 0 ? patch : null };
}

export function buildSitePatch(
	site: FarmProfileSite,
	values: SiteFormValues,
): FormPatchResult<SiteFormValues, PatchFarmSiteRequest> {
	const errors: FormErrors<SiteFormValues> = {};
	checkRequired(values.name, 'name', errors, 160);
	const area = parseOptionalPositiveNumber(values.areaM2);
	if (area.error) errors.areaM2 = area.error;
	if (!siteTypeOptions.some((option) => option.value === values.type)) {
		errors.type = productionProfileCopy.forms.validation.required;
	}
	if (!siteStatusOptions.some((option) => option.value === values.status)) {
		errors.status = productionProfileCopy.forms.validation.required;
	}
	if (Object.keys(errors).length > 0) return { errors, payload: null };

	const patch: PatchFarmSiteRequest = {};
	const name = values.name.trim();
	if (name !== site.name) patch.name = name;
	if (values.type !== site.type) patch.type = values.type;
	if (area.value !== site.areaM2) patch.areaM2 = area.value;
	if (values.status !== site.status) patch.status = values.status;
	return { errors: {}, payload: Object.keys(patch).length > 0 ? patch : null };
}

const vnDateFormatter = new Intl.DateTimeFormat('vi-VN', {
	timeZone: 'Asia/Ho_Chi_Minh',
	day: '2-digit',
	month: '2-digit',
	year: 'numeric',
});
const vnTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
	timeZone: 'Asia/Ho_Chi_Minh',
	hour: '2-digit',
	minute: '2-digit',
	hour12: false,
});
const vnDateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Ho_Chi_Minh',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});
const numberFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function formatFarmNumber(value: number): string {
	return numberFormatter.format(value);
}

export function formatDateLabel(value?: string | null): string {
	if (!value) return productionProfileCopy.garden.notUpdated;
	const datePart = value.slice(0, 10);
	if (!isValidDateString(datePart)) return value;
	const [year, month, day] = datePart.split('-');
	return `${day}/${month}/${year}`;
}

export function formatDateTimeLabel(value?: string | null): string {
	if (!value) return productionProfileCopy.garden.notUpdated;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	return `${vnDateFormatter.format(date)} ${vnTimeFormatter.format(date)}`;
}

/** Calendar day in Vietnam, regardless of the device timezone. */
export function formatVietnamDate(date: Date): string {
	return vnDateFormatter.format(date);
}

/** YYYY-MM-DD of that moment in Vietnam. */
export function vietnamDateKey(date: Date): string {
	return vnDateKeyFormatter.format(date);
}

function dateGroupLabel(value: string, now: Date): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return '';
	const todayKey = vietnamDateKey(now);
	const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
	const key = vietnamDateKey(date);
	if (key === todayKey) return 'Hôm nay';
	if (key === vietnamDateKey(yesterday)) return 'Hôm qua';
	return vnDateFormatter.format(date);
}

export function provenanceBadge(
	entry?: FarmProfileProvenanceEntry | null,
): { label: string; tone: BadgeTone } | null {
	if (!entry) return null;
	const label =
		productionProfileCopy.provenance[
			entry.source as keyof typeof productionProfileCopy.provenance
		] ?? 'Chưa rõ';
	const tone: BadgeTone =
		entry.source === 'photo_ocr' ? 'info' : entry.source === 'context' ? 'neutral' : 'neutral';
	return { label, tone };
}

/** Now in Vietnam, in the shape the date-time picker uses. */
export function vietnamNowInput(now = new Date()): string {
	return new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 16);
}

/** Whole days since the start; the start day is day 0. */
export function unitAgeDays(startDate: string, now = new Date()): number | null {
	const start = new Date(startDate);
	if (Number.isNaN(start.getTime())) return null;
	const days = (Date.parse(vietnamDateKey(now)) - Date.parse(vietnamDateKey(start))) / 86_400_000;
	return days >= 0 ? days : null;
}

/** "~10 m²" when the area was only an estimate. */
export function areaLabel(areaM2: number, approx = false): string {
	return `${approx ? '~' : ''}${formatFarmNumber(areaM2)} m²`;
}

const eventKindMap: Record<string, LogEventKind> = {
	PLANTING: 'plant',
	WATERING: 'water',
	WEEDING: 'other',
	PRUNING: 'other',
	MANUAL_PEST_REMOVAL: 'other',
	OBSERVATION: 'note',
	FERTILIZING: 'fertilize',
	PESTICIDE_APPLICATION: 'spray',
	VACCINATION: 'vaccine',
	HARVEST: 'harvest',
	FEEDING: 'feed',
	WEIGHING: 'weigh',
	WATER_QUALITY_CHECK: 'water_test',
};

/** "5 kg · Tốt · Gia đình"; what was not said stays out. */
export function harvestFacts(
	record: Pick<
		FarmHarvestRecord,
		'quantity' | 'quantityUnit' | 'quantityApprox' | 'quality' | 'purpose'
	>,
): string {
	const copy = productionProfileCopy.harvest;
	return [
		record.quantity === null
			? copy.noQuantity
			: `${record.quantityApprox ? '~' : ''}${formatFarmNumber(record.quantity)} ${record.quantityUnit ?? ''}`,
		copy.qualityLabels[record.quality ?? ''],
		copy.purposeLabels[record.purpose ?? ''],
	]
		.filter(Boolean)
		.join(' · ');
}

function harvestEventFacts(event: FarmRecordEvent): string {
	const payload = event.payload ?? {};
	return harvestFacts({
		quantity: typeof payload.quantity === 'number' ? payload.quantity : null,
		quantityUnit: String(payload.quantityUnit ?? ''),
		quantityApprox: payload.quantityApprox === true,
		quality: String(payload.quality ?? ''),
		purpose: String(payload.purpose ?? ''),
	});
}

export function eventToLogEntry(
	event: FarmRecordEvent,
	context: { siteName?: string; unitName?: string },
	now = new Date(),
): LogEntry {
	const source: LogSource =
		event.source === 'VOICE_CAPTURE' ? 'voice' : event.source === 'MANUAL' ? 'manual' : 'auto';
	const note =
		event.payload && typeof event.payload.note === 'string' ? event.payload.note : undefined;
	const harvest = event.eventType === 'HARVEST' ? harvestEventFacts(event) : '';
	const targetName = [context.unitName, context.siteName].filter(Boolean).join(' · ') || undefined;
	return {
		id: event.id,
		kind: eventKindMap[event.eventType] ?? 'other',
		title:
			productionProfileCopy.care.eventTitles[
				event.eventType as keyof typeof productionProfileCopy.care.eventTitles
			] ?? 'Hoạt động khác',
		// A day-only entry stores a placeholder hour the farmer never said.
		occurredAtLabel:
			event.timePrecision === 'DAY'
				? formatVietnamDate(new Date(event.occurredAt))
				: formatDateTimeLabel(event.occurredAt),
		dateGroupLabel: dateGroupLabel(event.occurredAt, now),
		source,
		...(targetName ? { targetName } : {}),
		...(harvest || note ? { detail: [harvest, note].filter(Boolean).join(' — ') } : {}),
	};
}

const unitKindByDomain: Record<string, ProductionUnitKind> = {
	CROP: 'crop',
	LIVESTOCK: 'herd',
	AQUA: 'pond',
};

export function unitToProductionUnitData(
	unit: FarmProfileUnit,
	siteName: string,
): ProductionUnitData {
	const kind = unitKindByDomain[unit.domain] ?? 'crop';
	const statusLabel =
		productionProfileCopy.care.seasonLabels[
			unit.status as keyof typeof productionProfileCopy.care.seasonLabels
		] ?? 'Chưa rõ';
	const status: ProductionUnitData['status'] = unit.status === 'CLOSED' ? 'warning' : 'ok';
	return {
		id: unit.id,
		kind,
		name: unit.speciesLabel,
		subtitle: [siteName, unit.variety].filter(Boolean).join(' · '),
		stageLabel: statusLabel,
		status,
		statusLabel,
		stats: [
			{
				label: productionProfileCopy.care.areaLabel,
				value:
					unit.areaM2 !== null && unit.areaM2 !== undefined
						? `${formatFarmNumber(unit.areaM2)} m²`
						: productionProfileCopy.garden.notUpdated,
			},
			{
				label: unit.domain === 'CROP' ? 'Số lượng cây/con' : 'Số lượng con',
				value:
					(unit.domain === 'CROP' ? unit.plantCount : (unit.stockCount ?? unit.plantCount)) !==
						null &&
					(unit.domain === 'CROP' ? unit.plantCount : (unit.stockCount ?? unit.plantCount)) !==
						undefined
						? `${unit.domain === 'CROP' ? unit.plantCount : (unit.stockCount ?? unit.plantCount)}`
						: productionProfileCopy.garden.notUpdated,
			},
			{ label: 'Bắt đầu', value: formatDateLabel(unit.startDate) },
		],
	};
}

const taskActionMap: Record<string, TaskAction> = {
	watering: 'water',
	tuoi: 'water',
	fertilize: 'fertilize',
	fertilizing: 'fertilize',
	spray: 'spray',
	harvest: 'harvest',
};

const taskStatusMap: Record<string, TaskStatus> = {
	PENDING: 'pending',
	OVERDUE: 'overdue',
	DONE: 'done',
	SKIPPED: 'skipped',
	CANCELLED: 'skipped',
};

export function profilePlanTaskToTodayTask(
	task: FarmProfilePlanTask,
	unitName?: string,
	now = new Date(),
): TodayTask {
	const dueDateKey = task.dueOn.slice(0, 10);
	const todayKey = vietnamDateKey(now);
	const timeLabel = dueDateKey === todayKey ? 'Hôm nay' : formatDateLabel(task.dueOn);
	return {
		id: task.id,
		timeLabel,
		title: task.title,
		action: taskActionMap[(task.code ?? '').toLowerCase()] ?? 'other',
		status: taskStatusMap[task.status] ?? 'pending',
		requiresAiCheck: task.safetyRequired,
		safetyRequired: task.safetyRequired,
		unitId: task.unitId,
		...(unitName ? { targetName: unitName } : {}),
	};
}

export function careTaskToTodayTask(task: CareTaskApiItem, now = new Date()): TodayTask {
	const dueDateKey = task.dueDate.slice(0, 10);
	const todayKey = vietnamDateKey(now);
	const isToday = dueDateKey === todayKey;
	const timePart = task.dueTime ? ` · ${task.dueTime}` : '';
	const timeLabel = isToday ? `Hôm nay${timePart}` : `${formatDateLabel(task.dueDate)}${timePart}`;
	const targetName = task.unit
		? [task.unit.speciesLabel, task.unit.siteName].filter(Boolean).join(' · ')
		: undefined;
	return {
		id: task.id,
		timeLabel,
		title: task.title,
		action: taskActionMap[task.taskType.toLowerCase()] ?? 'other',
		status: taskStatusMap[task.status] ?? 'pending',
		requiresAiCheck: task.safetyRequired,
		safetyRequired: task.safetyRequired,
		...(targetName ? { targetName } : {}),
		...(task.instructions ? { note: task.instructions } : {}),
	};
}

export type SafetyWindowLike = {
	unitId: string;
	outputType?: string;
	productKey: string;
	safeFrom: string;
	status: string;
	windowId?: string;
	id?: string;
	withholdDays?: number;
	appliedAt?: string;
};

export function safetyWindowToData(
	window: SafetyWindowLike,
	unitName: string | undefined,
	now = new Date(),
): SafetyWindowData {
	const safeFrom = new Date(window.safeFrom);
	const remainingMs = Number.isNaN(safeFrom.getTime()) ? 0 : safeFrom.getTime() - now.getTime();
	const remainingDays = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
	const withholdDays = window.withholdDays ?? 0;
	const totalDays = Math.max(withholdDays, remainingDays, 1);
	return {
		id: window.windowId ?? window.id,
		targetName: unitName ?? `Đơn vị ${window.unitId.slice(0, 8)}`,
		productName: window.productKey,
		...(window.appliedAt ? { lastUsedAt: formatDateTimeLabel(window.appliedAt) } : {}),
		// safeFrom is an instant: slicing its UTC date can show a day too early.
		safeAt: formatDateTimeLabel(window.safeFrom),
		remainingDays,
		totalDays,
		kind:
			window.outputType === 'MEAT' || window.outputType === 'EGG' || window.outputType === 'MILK'
				? 'livestock'
				: 'crop',
	};
}

export function healthStatusMeta(status: string): { label: string; tone: BadgeTone } {
	const label =
		productionProfileCopy.health.statusLabels[
			status as keyof typeof productionProfileCopy.health.statusLabels
		] ?? 'Chưa rõ';
	const tone: BadgeTone =
		status === 'COMPLETED'
			? 'safe'
			: status === 'FAILED'
				? 'danger'
				: status === 'NEEDS_RETAKE'
					? 'warn'
					: status === 'ANALYZING' || status === 'QUALITY_CHECK'
						? 'info'
						: 'neutral';
	return { label, tone };
}

export function healthRiskMeta(riskLevel: string): { label: string; tone: BadgeTone } {
	const label =
		productionProfileCopy.health.riskLabels[
			riskLevel as keyof typeof productionProfileCopy.health.riskLabels
		] ?? 'Chưa rõ';
	const tone: BadgeTone =
		riskLevel === 'HIGH'
			? 'danger'
			: riskLevel === 'MEDIUM'
				? 'warn'
				: riskLevel === 'LOW'
					? 'info'
					: 'safe';
	return { label, tone };
}

export function healthSeverityLabel(severity: string | null | undefined): string {
	if (!severity) return productionProfileCopy.garden.notUpdated;
	return healthRiskMeta(severity.toUpperCase()).label;
}

/**
 * Headline of the health block. Photo diagnosis only ever finds problems, so
 * missing or failed results must never be reported as a healthy crop.
 */
export function healthOverview(health: DiagnosisHealthView): { title: string; tone: BadgeTone } {
	const titles = productionProfileCopy.health.overviewTitles;
	const { riskLevel, totalCases } = health.summary;
	if (riskLevel === 'HIGH') return { title: titles.high, tone: 'danger' };
	if (riskLevel === 'MEDIUM') return { title: titles.medium, tone: 'warn' };
	if (riskLevel === 'LOW') return { title: titles.low, tone: 'info' };
	if (totalCases === 0) return { title: productionProfileCopy.health.emptyTitle, tone: 'neutral' };
	const found = health.cases.some((item) => item.status === 'COMPLETED' && item.primaryCandidate);
	return found
		? { title: titles.unknownSeverity, tone: 'warn' }
		: { title: titles.noResult, tone: 'neutral' };
}

export function healthWarningLabel(code: string): string {
	return (
		productionProfileCopy.health.warningLabels[
			code as keyof typeof productionProfileCopy.health.warningLabels
		] ?? 'Có điểm cần theo dõi'
	);
}

export function healthFeedbackLabel(rating: string): string {
	return (
		productionProfileCopy.health.ratingLabels[
			rating as keyof typeof productionProfileCopy.health.ratingLabels
		] ?? 'Chưa rõ'
	);
}

export function healthSelectedLabel(healthCase: DiagnosisHealthCase): string {
	if (!healthCase.selectedCandidateId) return productionProfileCopy.health.selectedNone;
	if (healthCase.primaryCandidate?.candidateId === healthCase.selectedCandidateId) {
		return productionProfileCopy.health.selectedThis;
	}
	return healthCase.selectedCandidateId;
}

export function healthConfidenceScore(
	health: DiagnosisHealthView | null | undefined,
): number | null {
	const candidate = health?.cases[0]?.primaryCandidate;
	if (!candidate || typeof candidate.confidence !== 'number') return null;
	return Math.max(0, Math.min(100, Math.round(candidate.confidence * 100)));
}

export function safetyProfileGroups(profile: Record<string, unknown> | null): string[] {
	if (!profile || !Array.isArray(profile.groups)) return [];
	return profile.groups.filter((item): item is string => typeof item === 'string');
}

export function safetyGroupLabel(group: string): string {
	return sensitiveGroupLabel(group);
}

export function safetyVerdictLabel(status: { verdict: string } | null | undefined): string {
	if (!status) return '';
	return (
		productionProfileCopy.safety.verdictLabels[
			status.verdict as keyof typeof productionProfileCopy.safety.verdictLabels
		] ?? 'Chưa rõ'
	);
}

export function unitNamesById(sites: FarmProfileSite[]): Map<string, string> {
	const names = new Map<string, string>();
	for (const site of sites) {
		for (const unit of site.units ?? []) {
			names.set(unit.id, unit.speciesLabel);
		}
	}
	return names;
}
