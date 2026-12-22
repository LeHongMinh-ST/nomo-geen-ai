import type { UnitOption, VerdictCriterion, VerdictLevel } from '#lib/components';
import type { IconName } from '#lib/icons/paths';

export interface ActionTypeOption {
	value: string;
	label: string;
	icon: IconName;
	description?: string;
	/** Tưới nước / thu hoạch... không cần vật tư. Mặc định true. */
	requiresProduct?: boolean;
}

export interface TargetOption {
	id: string;
	name: string;
	kind?: 'crop' | 'herd' | 'pond' | string;
	subtitle?: string;
	stage?: string;
	icon?: IconName;
}

export type ProductSource = 'inventory' | 'label' | 'search';

export interface ProductOption {
	id: string;
	name: string;
	activeIngredient?: string;
	dosageHint?: string;
	withdrawalPeriod?: string;
	source?: ProductSource;
}

export type DoseUnit = UnitOption;

export type DoseStatus = 'unknown' | 'ok' | 'high' | 'low';

export interface DoseChange {
	value: number | null;
	unit: string;
	status: DoseStatus;
}

export interface WeatherAdvice {
	tone: 'safe' | 'caution' | 'unsafe';
	title: string;
	detail?: string;
	suggestedTimeLabel?: string;
	rainProbability?: number;
	wind?: string;
	temperature?: string;
}

export interface RuleCheckItem {
	id?: string;
	code: string;
	label: string;
	detail?: string;
	remediation?: string;
	severity?: 'critical' | 'warning' | 'info' | 'pass';
}

export interface AlternativePlan {
	id?: string;
	title: string;
	detail?: string;
	tag?: string;
	/** Phương án không hóa chất được ưu tiên hiển thị trước. */
	nonChemical?: boolean;
}

export interface SafetyWindowData {
	id?: string;
	targetName: string;
	productName?: string;
	activeIngredient?: string;
	dose?: string;
	lastUsedAt?: string;
	safeAt?: string;
	remainingDays: number;
	totalDays: number;
	kind?: 'crop' | 'livestock';
	sensitiveGroups?: string[];
	sensitiveSafeAt?: string;
	explanation?: string;
	reminderSet?: boolean;
}

export type SafetyStatus = 'safe' | 'waiting' | 'caution' | 'forbidden';

export interface FoodSafetyItem {
	id: string;
	name: string;
	subtitle?: string;
	status: SafetyStatus;
	detail?: string;
	safeAt?: string;
	productName?: string;
	activeIngredient?: string;
	icon?: IconName;
}

export interface FoodSafetySummary {
	safe: number;
	waiting: number;
	caution: number;
	forbidden: number;
}

export type PreHarvestOutcome = 'safe' | 'caution' | 'not_yet';

export interface PreHarvestResult {
	outcome: PreHarvestOutcome;
	conclusion: string;
	targetName: string;
	criteria: VerdictCriterion[];
	productName?: string;
	activeIngredient?: string;
	safeAt?: string;
	adultsSafeAt?: string;
	sensitiveSafeAt?: string;
	sensitiveGroups?: string[];
	/** 0–100, do lớp dữ liệu/Rule Engine cung cấp. */
	completeness: number;
	prepTip?: string;
	disclaimer?: string;
	reasons?: RuleCheckItem[];
}

export interface ActionCheckVerdict {
	level: VerdictLevel;
	conclusion: string;
	criteria: VerdictCriterion[];
	reasons?: RuleCheckItem[];
	alternatives?: AlternativePlan[];
	safetyWindow?: SafetyWindowData;
	disclaimer?: string;
	primaryLabel?: string;
	secondaryLabel?: string;
}

export type HarvestQuality = 'poor' | 'temporary' | 'fair' | 'good' | 'excellent';
export type HarvestPurpose = 'family' | 'sell' | 'gift';
export type HarvestSyncState = 'synced' | 'pending' | 'failed';

export interface HarvestFormValue {
	quantity: number | null;
	unit: string;
	harvestedAt: string;
	photoUrl?: string;
	quality?: HarvestQuality;
	purpose?: HarvestPurpose;
	continuous: boolean;
	finished?: boolean;
	note?: string;
}

export type SymptomQuestionKind = 'number' | 'choice';

export interface SymptomOption {
	value: string;
	label: string;
}

export interface SymptomQuestion {
	id: string;
	label: string;
	hint?: string;
	kind: SymptomQuestionKind;
	required?: boolean;
	unit?: string;
	min?: number;
	max?: number;
	options?: SymptomOption[];
}

export type SymptomAnswer = string | number | null;
export type SymptomAnswers = Record<string, SymptomAnswer>;

export interface ExtensionContact {
	name: string;
	role?: string;
	area?: string;
	phone: string;
	hours?: string;
	support?: string;
}

export interface ActionCheckStepCopy {
	value: string;
	label: string;
}

export interface VietGapUnit {
	id: string;
	label: string;
	siteName?: string;
}
