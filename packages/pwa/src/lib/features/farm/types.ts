import type { SafetyStatus } from '#lib/features/safety';
import type { IconName } from '#lib/icons/paths';

export type FarmDomain = 'crop' | 'livestock' | 'aqua';
export type SyncState = 'synced' | 'pending' | 'failed';

export interface FarmCountItem {
	label: string;
	value: string | number;
	icon?: IconName;
}

export interface FarmWeatherSnapshot {
	summary?: string;
	temperature?: string;
	humidity?: string;
	rainProbability?: number;
	icon?: IconName;
}

export interface FarmSummaryData {
	id?: string;
	name: string;
	description?: string;
	locationLabel?: string;
	healthScore?: number | null;
	healthLabel?: string;
	healthSource?: string;
	weather?: FarmWeatherSnapshot | null;
	counts?: FarmCountItem[];
	domains?: FarmDomain[];
}

export type WeatherAlertTone = 'info' | 'safe' | 'warn' | 'danger';

export interface WeatherAlertData {
	id?: string;
	tone: WeatherAlertTone;
	title: string;
	description?: string;
	timing?: string;
	actions?: string[];
}

export interface UtilityGroup {
	id: string;
	label: string;
	description?: string;
}

export interface UtilityShortcut {
	id: string;
	label: string;
	icon: IconName;
	groupId?: string;
	description?: string;
	badge?: string | number;
	disabled?: boolean;
}

export type TaskAction =
	| 'water'
	| 'fertilize'
	| 'spray'
	| 'medicine'
	| 'vaccine'
	| 'feed'
	| 'harvest'
	| 'egg'
	| 'weigh'
	| 'other';

export type TaskStatus = 'pending' | 'done' | 'skipped' | 'overdue';

export interface TodayTask {
	id: string;
	timeLabel: string;
	title: string;
	action?: TaskAction;
	targetName?: string;
	unitId?: string;
	domain?: FarmDomain;
	note?: string;
	status?: TaskStatus;
	doneAt?: string;
	doneBy?: string;
	/** Override the action-based rule for “Kiểm tra với AI”. */
	requiresAiCheck?: boolean;
	/** Task from care plan that must be completed through the safety flow. */
	safetyRequired?: boolean;
	syncState?: SyncState;
}

export type HarvestKind = 'crop' | 'herd' | 'pond' | 'egg' | 'fish';

export interface HarvestMetric {
	label: string;
	value: string;
}

export interface HarvestUpcomingItem {
	id: string;
	name: string;
	kind: HarvestKind;
	subtitle?: string;
	status: SafetyStatus;
	statusLabel?: string;
	safeAt?: string;
	metrics?: HarvestMetric[];
	note?: string;
	icon?: IconName;
	disabled?: boolean;
}

export type ProductionUnitKind = 'crop' | 'herd' | 'pond';

export interface GrowthStage {
	id?: string;
	label: string;
	startDay?: number;
	endDay?: number;
}

export interface ProductionUnitData {
	id: string;
	kind: ProductionUnitKind;
	name: string;
	subtitle?: string;
	stageLabel?: string;
	stageIndex?: number;
	stages?: GrowthStage[];
	ageLabel?: string;
	healthScore?: number | null;
	healthLabel?: string;
	nextTask?: { title: string; dueLabel?: string } | null;
	stats?: Array<{ label: string; value: string }>;
	status?: 'ok' | 'warning' | 'danger';
	statusLabel?: string;
}

export interface CropDetailData {
	name: string;
	variety?: string;
	siteLabel?: string;
	areaLabel?: string;
	plantedAtLabel?: string;
	ageLabel?: string;
	stageLabel?: string;
	stageIndex?: number;
	stages?: GrowthStage[];
	healthScore?: number | null;
	healthLabel?: string;
	healthSource?: string;
	harvestWindowLabel?: string;
	nextTask?: { title: string; dueLabel?: string } | null;
}

export type LogSource = 'auto' | 'voice' | 'manual';

export type LogEventKind =
	| 'plant'
	| 'water'
	| 'fertilize'
	| 'spray'
	| 'harvest'
	| 'feed'
	| 'medicine'
	| 'vaccine'
	| 'egg'
	| 'weigh'
	| 'water_test'
	| 'death'
	| 'add'
	| 'sell'
	| 'slaughter'
	| 'note'
	| 'disease'
	| 'other';

export interface LogEntry {
	id: string;
	kind: LogEventKind;
	title: string;
	occurredAtLabel: string;
	dateGroupLabel?: string;
	targetName?: string;
	detail?: string;
	source: LogSource;
	photoUrl?: string;
	photoAlt?: string;
	cost?: number | null;
	aiChecked?: boolean;
	aiVerdict?: string;
	overrodeWarning?: boolean;
	syncState?: SyncState;
	authorName?: string;
	note?: string;
	adjustsEntryId?: string;
	adjustmentReason?: string;
}

export interface LogFilterValue {
	search: string;
	kind: string;
	source: LogSource | 'all';
}

export interface LogAdjustmentValue {
	entryId: string;
	correctedValue: string;
	reason: string;
	note?: string;
}

export interface QuickLogOption {
	value: string;
	label: string;
	icon: IconName;
	description?: string;
	requiresAiCheck?: boolean;
}

export type ReminderKind = 'template' | 'free';
export type ReminderRepeat = 'none' | 'daily' | 'weekly' | 'stage' | 'custom';
export type ReminderStatus = 'upcoming' | 'done' | 'skipped_rain' | 'overdue';

export interface ReminderData {
	id: string;
	title: string;
	kind: ReminderKind;
	status?: ReminderStatus;
	targetName?: string;
	timeLabel?: string;
	dateLabel?: string;
	repeatLabel?: string;
	skipWhenRain?: boolean;
	requiresAiCheck?: boolean;
	doneAtLabel?: string;
	rainSkippedReason?: string;
	note?: string;
	enabled?: boolean;
}

export interface ReminderFormValue {
	title: string;
	targetName?: string;
	kind: ReminderKind;
	repeat: ReminderRepeat;
	time: string;
	skipWhenRain: boolean;
	remindHousehold: boolean;
	note?: string;
}

export interface RescheduleProposal {
	id?: string;
	reminderId?: string;
	reminderTitle: string;
	reason: string;
	currentTimeLabel: string;
	suggestedTimeLabel: string;
	status?: 'proposed' | 'accepted' | 'kept' | 'expired';
}

export interface TemplateTask {
	id: string;
	title: string;
	dayOffset?: number;
	dayLabel?: string;
	stage?: string;
	note?: string;
	done?: boolean;
	skipped?: boolean;
	requiresAiCheck?: boolean;
}

export interface CareTemplateData {
	id: string;
	name: string;
	kindLabel?: string;
	regionLabel?: string;
	durationLabel?: string;
	taskCount?: number;
	status?: 'approved' | 'pending' | 'expired';
	statusLabel?: string;
	sourceLabel?: string;
	approvedBy?: string;
	approvedAtLabel?: string;
	description?: string;
	stages?: GrowthStage[];
	tasks?: TemplateTask[];
}

export interface WeeklyHealthData {
	weekLabel?: string;
	lines: string[];
	score?: number | null;
	scoreLabel?: string;
	deltaLabel?: string;
	sourceLabel?: string;
	highlights?: Array<{ label: string; value: string; tone?: 'safe' | 'warn' | 'danger' | 'info' }>;
}

export interface WeatherCurrent {
	temperature?: string;
	condition?: string;
	icon?: IconName;
	humidity?: string;
	rainProbability?: number;
	wind?: string;
	uv?: string;
}

export interface WeatherHourlyPoint {
	timeLabel: string;
	temperature?: string;
	condition?: string;
	icon?: IconName;
	rainProbability?: number;
}

export interface WeatherDailyPoint {
	dateLabel: string;
	weekdayLabel?: string;
	condition?: string;
	icon?: IconName;
	minTemp?: string;
	maxTemp?: string;
	rainProbability?: number;
	rainAmountLabel?: string;
}

export interface SprayWindow {
	id?: string;
	timeLabel: string;
	quality: 'good' | 'fair' | 'avoid';
	label?: string;
	detail?: string;
	rainProbability?: number;
}

export interface WeatherPanelData {
	communeLabel?: string;
	updatedAtLabel?: string;
	current?: WeatherCurrent;
	hourly?: WeatherHourlyPoint[];
	daily?: WeatherDailyPoint[];
	sprayWindows?: SprayWindow[];
	alerts?: WeatherAlertData[];
	sourceLabel?: string;
}

export interface SeasonalityMonth {
	month: number;
	label?: string;
	lunarLabel?: string;
	crops?: string[];
	livestock?: string[];
	aquaculture?: string[];
	note?: string;
	current?: boolean;
}

export interface SeasonalityData {
	regionLabel?: string;
	currentMonth?: number;
	months: SeasonalityMonth[];
	advice?: string;
	sourceLabel?: string;
	updatedAtLabel?: string;
}

export interface HerdData {
	id: string;
	name: string;
	speciesLabel?: string;
	purposeLabel?: string;
	count?: number;
	countUnit?: string;
	breakdownLabel?: string;
	ageLabel?: string;
	avgWeightLabel?: string;
	eggsPerDayLabel?: string;
	feedPerDayLabel?: string;
	feedStockLabel?: string;
	withdrawalStatus?: SafetyStatus;
	withdrawalLabel?: string;
	withdrawalUntilLabel?: string;
	healthLabel?: string;
	note?: string;
}

export type HerdMovementType = 'add' | 'death' | 'cull' | 'sell' | 'slaughter';

export interface HerdMovementValue {
	type: HerdMovementType;
	count: number;
	occurredAt: string;
	recordedBy?: string;
	note?: string;
	photoUrl?: string;
}

export interface WeightSampleValue {
	sampleCount: number;
	averageWeightKg: number;
	sampledAt: string;
	note?: string;
}

export interface FeedPlanData {
	feedName?: string;
	amountPerDayLabel?: string;
	stockLabel?: string;
	daysLeft?: number;
	mealsPerDay?: number;
	mealTimes?: string[];
	status?: 'ok' | 'low' | 'out' | 'empty';
	statusLabel?: string;
	note?: string;
}

export type VaccinationStatus = 'done' | 'due' | 'upcoming' | 'overdue' | 'skipped';

export interface VaccinationItem {
	id: string;
	name: string;
	method?: string;
	dueDateLabel?: string;
	dueDayLabel?: string;
	status: VaccinationStatus;
	statusLabel?: string;
	doneAtLabel?: string;
	doseLabel?: string;
	note?: string;
	requiresCheck?: boolean;
}

export interface VaccinationRecordValue {
	itemId?: string;
	vaccineName: string;
	method?: string;
	doseLabel?: string;
	vaccinatedAt: string;
	recordedBy?: string;
	note?: string;
}

export interface EggCollectionValue {
	count: number;
	collectedAt: string;
	note?: string;
	flaggedForDiscard: boolean;
}
