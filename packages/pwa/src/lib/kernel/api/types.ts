/**
 * OpenAPI contract types for the PWA endpoints it consumes.
 * Mirrors packages/server controllers + DTOs (prefix /api/v1).
 * Auth contract: access token in JSON; refresh token in HttpOnly cookie + X-CSRF-Token header.
 */

import type { HouseholdGoal, SensitiveGroup } from '../household-profile';

export interface ApiErrorBody {
	statusCode: number;
	error?: string;
	code?: string;
	message: string | string[];
	details?: unknown;
	path?: string;
	timestamp?: string;
}

export interface ApiErrorContent {
	content: {
		'application/json': ApiErrorBody;
	};
}

export interface AuthTokens {
	accessToken: string;
	tokenType: 'Bearer';
	expiresIn: number;
	csrfToken?: string;
}

export type AccountRole = 'FARMER' | 'EDITOR' | 'ADMIN';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED';

export interface SafeAccount {
	accountId: string;
	loginIdentifier: string;
	role: AccountRole;
	status: AccountStatus;
}

export interface HouseholdProfile {
	householdId: string;
	displayName: string;
	provinceCode: string;
	communeCode: string;
	textScale: 'normal' | 'large' | string;
	voiceEnabled: boolean;
	notifyWeather: boolean;
	notifyDiagnosis: boolean;
	notifyCapture: boolean;
	reminderEnabled: boolean;
	quietHoursStart: string | null;
	quietHoursEnd: string | null;
	goals: HouseholdGoal[];
	sensitiveGroups: SensitiveGroup[];
}

/** Raw Prisma household returned by GET/PATCH /households/me*. */
export interface HouseholdRecord {
	id: string;
	ownerAccountId: string;
	displayName: string;
	provinceCode: string;
	communeCode: string;
	textScale: 'normal' | 'large' | string;
	voiceEnabled: boolean;
	notifyWeather: boolean;
	notifyDiagnosis: boolean;
	notifyCapture: boolean;
	reminderEnabled: boolean;
	quietHoursStart: string | null;
	quietHoursEnd: string | null;
	goals: HouseholdGoal[];
	sensitiveGroups: SensitiveGroup[];
	status: string;
	createdAt: string;
	updatedAt: string;
}

export interface AuthResponse extends AuthTokens {
	account: SafeAccount;
	household: HouseholdProfile;
}

/** In-memory app session; access token lives in token-store, refresh token in HttpOnly cookie. */
export interface AuthSession {
	account: SafeAccount;
	household: HouseholdProfile;
}

export interface MeResponse {
	account: SafeAccount;
	household: HouseholdProfile | null;
}

export interface HouseholdResponse {
	household: HouseholdRecord;
	consents: unknown[];
}

export interface RegisterRequest {
	loginIdentifier: string;
	password: string;
	displayName: string;
	provinceCode: string;
	communeCode: string;
	deviceLabel?: string;
}

export interface LoginRequest {
	loginIdentifier: string;
	password: string;
	deviceLabel?: string;
}

export interface UpdateHouseholdRequest {
	displayName?: string;
	provinceCode?: string;
	communeCode?: string;
	goals?: HouseholdGoal[];
	sensitiveGroups?: SensitiveGroup[];
}

export interface UpdatePreferencesRequest {
	textScale?: 'normal' | 'large';
	voiceEnabled?: boolean;
	notifyWeather?: boolean;
	notifyDiagnosis?: boolean;
	notifyCapture?: boolean;
	reminderEnabled?: boolean;
	quietHoursStart?: string | null;
	quietHoursEnd?: string | null;
}

export type CaptureFieldSource =
	'user_voice' | 'user_text' | 'user_chip' | 'user_skip' | 'photo_ocr' | 'context' | 'default';

export type CaptureFieldStatus =
	'auto' | 'confirmed' | 'approx' | 'deferred' | 'rejected' | 'unknown';

export interface CaptureFieldProvenance {
	path: string;
	rawValue?: unknown;
	value?: unknown;
	source: CaptureFieldSource | string;
	status: CaptureFieldStatus | string;
	confidence?: number;
}

export interface CaptureDraft {
	draftId: string;
	operation: 'CREATE' | 'UPDATE';
	entityType:
		| 'SITE'
		| 'PRODUCTION_UNIT'
		| 'EVENT_LOG'
		| 'FARM_PROFILE'
		| 'HOUSEHOLD_PROFILE'
		| 'CARE_PLAN';
	payload: Record<string, unknown>;
	fieldProvenance: CaptureFieldProvenance[];
	missingRequired: string[];
	missingRecommended: string[];
	warnings: string[];
	status: string;
}

export interface CaptureTurn {
	turnId: string;
	role: 'USER' | 'ASSISTANT';
	modality: string;
	text: string | null;
	assistantQuestion: string | null;
	createdAt: string;
}

export interface CaptureChoiceOption {
	value: string;
	label: string;
}

export type GardenField =
	'areaM2' | 'crops' | 'location' | 'purpose' | 'soilType' | 'baselineInputNote' | 'plannedStart';

export interface GardenChecklistItem {
	field: GardenField;
	label: string;
	state: 'COMPLETED' | 'MISSING' | 'DEFERRED';
	required: boolean;
}

export interface CaptureSessionResponse {
	sessionId: string;
	state: string;
	draftVersion: number;
	schemaVersion: number;
	context: Record<string, unknown>;
	expiresAt: string;
	discardReason: string | null;
	assistantQuestion: string | null;
	options: CaptureChoiceOption[];
	drafts: CaptureDraft[];
	turns: CaptureTurn[];
	gardenChecklist?: GardenChecklistItem[];
}

export interface CreateCaptureSessionRequest {
	farmId?: string;
	siteId?: string;
	unitId?: string;
	careTaskId?: string;
	screen?: string;
}

export interface SubmitCaptureTurnRequest {
	clientTurnId?: string;
	text?: string;
	transcript?: string;
	modality?: 'TEXT' | 'VOICE' | 'CHIP';
	chip?: {
		slot: string;
		value: unknown;
		label?: string;
	};
}

export interface CorrectCaptureFieldRequest {
	draftId: string;
	path: string;
	value: unknown;
	source?: 'user_text' | 'user_chip' | 'user_voice';
}

export interface ConfirmCaptureRequest {
	draftVersion: number;
	idempotencyKey: string;
}

export interface CreatedCaptureRef {
	draftId: string;
	entityType: string;
	id: string;
}

export interface CaptureCommitResponse {
	commitId: string;
	sessionId: string;
	status: string;
	createdRefs: CreatedCaptureRef[];
	/** New crops or animals that have an approved schedule and no plan yet. */
	planSuggestions?: { unitId: string; speciesLabel: string; siteName: string }[];
	idempotencyKey: string;
	committedAt: string;
}

export interface SpeechTranscriptionResponse {
	transcript: string;
	confidence?: number;
	meta?: Record<string, unknown>;
	media?: Record<string, unknown>;
}

export interface SpeechAsrStatusResponse {
	providerId: string;
	providerKind: string;
	localFallback: boolean;
	modelVersion: string;
}

export interface SpeechTtsStatusResponse {
	providerId: string;
	providerKind: string;
	localFallback: boolean;
	modelVersion: string;
	regionVoices?: {
		bac?: string;
		trung?: string;
		nam?: string;
	};
}

export interface WeatherLocation {
	provinceCode: string;
	communeCode: string;
}

export interface WeatherAlert {
	alertId: string;
	type: string;
	severity: string;
	title: string;
	message: string;
	validFrom: string;
	validTo: string;
	source: string;
	status: string;
}

export interface WeatherSnapshot {
	snapshotId: string;
	location: WeatherLocation;
	observedAt: string;
	validFrom: string;
	validUntil: string;
	current: Record<string, unknown>;
	hourly: unknown[];
	daily: unknown[];
	source: string;
	fetchedAt: string;
}

export interface WeatherImpact {
	code: string;
	severity: string;
	signal: string;
	description: string;
	recommendation: string;
	action: string;
	policyVersion: string;
	unitId: string | null;
	domain?: string | null;
	speciesId?: string | null;
	speciesLabel?: string | null;
	lifecycle?: string;
	missingData?: string[];
}

export interface WeatherImpactMissingData {
	unitId: string;
	fields: string[];
}

export interface WeatherCurrentQuery {
	provinceCode?: string;
	communeCode?: string;
	latitude?: number;
	longitude?: number;
}

export interface WeatherCurrentResponse {
	available: boolean;
	reason?: string;
	location: WeatherLocation;
	snapshot?: WeatherSnapshot;
	alerts: WeatherAlert[];
	stale?: boolean;
	policyVersion?: string;
	affectedUnitIds?: string[];
	impacts?: WeatherImpact[];
	missingData?: WeatherImpactMissingData[];
}

export interface NewsArticleSummary {
	articleId: string;
	slug: string;
	title: string;
	summary: string;
	coverMediaId: string | null;
	category: string;
	tags: string[];
	regionCodes: string[];
	author: string | null;
	status: string;
	publishedAt: string | null;
	revision: number;
	createdAt: string;
	updatedAt: string;
}

export interface NewsBodyBlock {
	type?: string;
	text?: string;
	[key: string]: unknown;
}

export interface NewsSource {
	title?: string;
	url?: string;
	publisher?: string;
	[key: string]: unknown;
}

export interface NewsArticleDetail extends NewsArticleSummary {
	bodyBlocks: NewsBodyBlock[];
	sources: NewsSource[];
}

export type NotificationCategory =
	| 'WEATHER_ALERT'
	| 'DIAGNOSIS_RESULT'
	| 'CAPTURE_SAVED'
	| 'CARE_REMINDER'
	| 'SAFETY_ALERT'
	| 'SYSTEM'
	| string;

export type NotificationTabApi = 'all' | 'weather' | 'qa' | 'reminder' | 'safety';

export interface NotificationApiItem {
	notificationId: string;
	category: NotificationCategory;
	priority: string;
	title: string;
	body: string;
	payloadRefs: Record<string, unknown>;
	readAt: string | null;
	createdAt: string;
}

export interface NotificationsResponse {
	items: NotificationApiItem[];
	unreadCount: number;
}

export interface PushConfigResponse {
	enabled: boolean;
	publicKey: string | null;
}

export interface PushSubscribeRequest {
	endpoint: string;
	keys: { p256dh: string; auth: string };
	userAgent?: string;
}

export interface PushSubscribeResponse {
	subscribed: boolean;
}

export interface PushUnsubscribeResponse {
	unsubscribed: boolean;
}

export type CareTaskStatus = 'PENDING' | 'OVERDUE' | 'DONE' | 'SKIPPED' | 'CANCELLED' | string;

export interface CareTaskActionState {
	action: 'NONE' | 'COMPLETE' | 'SAFETY_FLOW';
	canComplete: boolean;
	canSkip: boolean;
	canReschedule: boolean;
	safetyFlowRequired: boolean;
	safetyFlowIntent: 'record_input_application' | null;
}

export interface CareTaskUnitSummary {
	id: string;
	speciesId: string | null;
	speciesLabel: string;
	siteId: string;
	siteName: string | null;
}

export interface CareTaskPlanSummary {
	id: string;
	status: string;
	unitId: string;
	templateId: string;
	templateVersion: number;
	startDate: string;
}

export interface CareTaskApiItem {
	id: string;
	taskId: string;
	planId: string;
	unitId: string;
	title: string;
	taskType: string;
	instructions: string | null;
	dueDate: string;
	dueTime: string | null;
	status: CareTaskStatus;
	safetyRequired: boolean;
	completedEventId: string | null;
	completedAt: string | null;
	skippedReason: string | null;
	version: number;
	actions: CareTaskActionState;
	unit: CareTaskUnitSummary | null;
	plan: CareTaskPlanSummary;
	createdAt: string;
	updatedAt: string;
}

export interface CareTodayResponse {
	timezone: string;
	date: string;
	today: CareTaskApiItem[];
	tomorrow: CareTaskApiItem[];
	overdue: CareTaskApiItem[];
}

export interface CompleteCareTaskRequest {
	idempotencyKey?: string;
	outputType?: 'PRODUCE' | 'MEAT' | 'EGG' | 'MILK' | 'AQUA' | string;
}

export interface CompleteCareTaskResponse {
	task: CareTaskApiItem;
	event: {
		id: string;
		eventId: string;
		eventType: string;
		occurredAt: string;
		unitId: string;
		siteId: string | null;
	} | null;
	replayed: boolean;
}

export interface SkipCareTaskRequest {
	reason?: string;
	idempotencyKey?: string;
}

export interface RescheduleCareTaskRequest {
	dueDate: string;
	dueTime?: string | null;
	expectedVersion: number;
	idempotencyKey?: string;
}

export interface RecordCareTaskApplicationRequest {
	productKey: string;
	productVersion?: number;
	appliedAt: string;
	quantity?: string;
	outputType?: 'PRODUCE' | 'MEAT' | 'EGG' | 'MILK' | 'AQUA' | string;
	actionType?: string;
	idempotencyKey?: string;
	note?: string;
}

export interface RecordCareTaskApplicationResponse {
	task: {
		id: string;
		status: string;
		completedEventId: string | null;
		completedAt: string | null;
		version: number;
	};
	event: {
		id: string;
		eventType: string;
		occurredAt: string;
		unitId: string | null;
		siteId: string | null;
	} | null;
	checkId: string | null;
	windowId?: string | null;
	replayed: boolean;
}

export interface ApprovedProductTargetUseApi {
	id: string;
	speciesId: string | null;
	targetLabel: string;
	outputType: string;
	withholdDays: number | null;
	contraindicated: boolean;
	note: string | null;
}

export interface ApprovedProductApi {
	productKey: string;
	productVersion: number;
	name: string;
	activeIngredient: string;
	productGroup: string | null;
	targetUses: ApprovedProductTargetUseApi[];
}

export interface MediaAssetResponse {
	mediaId: string;
	purpose: string;
	mime: string;
	sizeBytes: number;
	checksum: string;
	originalName: string | null;
	status: string;
	ttlAt: string | null;
	createdAt: string;
}

export interface MediaSignedUrlResponse {
	mediaId: string;
	url: string;
	expiresAt: string;
}

export type DiagnosisCaseStatus =
	'DRAFT' | 'QUALITY_CHECK' | 'ANALYZING' | 'COMPLETED' | 'NEEDS_RETAKE' | 'FAILED' | string;

export interface DiagnosisCandidateApi {
	candidateId: string;
	profileId: string | null;
	knowledgeVersion: number | null;
	label: string;
	/** Model confidence in the 0–1 range. */
	confidence: number;
	severity: string | null;
	observedSymptoms: string[];
	adviceRefs: string[];
	chemicalAllowed: boolean;
	rank: number;
}

export interface DiagnosisQualityApi {
	score?: number;
	acceptable?: boolean;
	flags?: string[];
	retakeGuidance?: string;
	/** Why the photo matched no approved profile; absent on cases analysed before this existed. */
	issue?: 'UNCLEAR' | 'NOT_SUBJECT' | 'OUT_OF_CATALOG';
	/** Unreviewed model note for OUT_OF_CATALOG; never contains a treatment. */
	observation?: { seen: string; possibleCauses: string[] };
	/** Unreviewed web suggestion for a photo outside the approved catalog. */
	webSuggestion?: {
		text: string;
		citations: Array<{ title: string; url: string }>;
	};
}

export interface DiagnosisCaseResponse {
	caseId: string;
	status: DiagnosisCaseStatus;
	subjectDomain: string;
	unitId: string | null;
	siteId: string | null;
	speciesId: string | null;
	originConversationId: string | null;
	selectedCandidateId: string | null;
	mediaIds: string[];
	quality: DiagnosisQualityApi | null;
	candidates: DiagnosisCandidateApi[];
	disclaimer: string;
	disclaimerVersion: string | null;
	modelVersion: string | null;
	kbVersion: string | null;
	policyVersion: string | null;
	errorCode: string | null;
	createdAt: string;
	completedAt: string | null;
}

export interface CreateDiagnosisCaseRequest {
	mediaIds: string[];
	speciesId?: string;
	domain?: 'CROP' | 'LIVESTOCK' | 'AQUA';
	unitId?: string;
	siteId?: string;
	originConversationId?: string;
	idempotencyKey?: string;
	clientRequestId?: string;
}

export type DiagnosisRating = 'HELPFUL' | 'NOT_HELPFUL';

export interface DiagnosisFeedbackRequest {
	rating: DiagnosisRating;
	actualResult?: string;
	note?: string;
}

export interface DiagnosisFeedbackResponse {
	id: string;
	caseId: string;
	householdId: string;
	rating: DiagnosisRating;
	actualResult: string | null;
	note: string | null;
	createdAt: string;
}

export interface NotificationRecord {
	id: string;
	householdId: string;
	category: string;
	priority: string;
	title: string;
	body: string;
	payloadRefs: Record<string, unknown>;
	sourceEventId: string;
	readAt: string | null;
	createdAt: string;
}

export type AdvisoryAnswerKind = 'GROUNDED' | 'FALLBACK' | 'ESCALATE' | 'REFUSED';
export type AdvisoryFeedbackRating = 'USEFUL' | 'NOT_USEFUL';

export interface AdvisoryCitationSource {
	title: string;
	url?: string;
	publisher?: string;
	accessedAt?: string;
}

export interface AdvisoryCitation {
	knowledgeItemId?: string;
	version?: number;
	title: string;
	url?: string;
	source?: string;
	chunkId?: string;
	kind?: string;
	sources?: AdvisoryCitationSource[];
	scope?: Record<string, unknown>;
	updatedAt?: string;
}

export interface AskAdvisoryQuestionRequest {
	question: string;
	conversationId?: string;
	speciesId?: string;
	modality?: 'TEXT' | 'VOICE' | 'CHIP' | 'SYSTEM';
	screen?: string;
}

export interface AskAdvisoryQuestionResponse {
	conversationId: string;
	answerId: string;
	answer: {
		text: string;
		answerKind: AdvisoryAnswerKind;
		citations: AdvisoryCitation[];
		modelVersion: string;
		promptVersion: string;
		kbVersion: string;
		quota?: QuotaState;
	};
}

export interface SubmitAdvisoryFeedbackRequest {
	rating: AdvisoryFeedbackRating;
	reasonCode?: string;
	note?: string;
}

export interface AdvisoryFeedback {
	id: string;
	answerId: string;
	householdId: string;
	rating: AdvisoryFeedbackRating;
	reasonCode?: string | null;
	note?: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface AdvisoryConversation {
	id: string;
	householdId: string;
	context: Record<string, unknown>;
	status: 'ACTIVE' | 'CLOSED';
	createdAt: string;
	updatedAt: string;
}

export interface AdvisoryConversationMessage {
	id: string;
	conversationId: string;
	role: 'USER' | 'ASSISTANT' | 'SYSTEM';
	content: string;
	modality: string;
	citations: AdvisoryCitation[];
	metadata?: Record<string, unknown> | null;
	answerLogId?: string | null;
	createdAt: string;
}

export interface AdvisoryConversationDetail {
	conversation: AdvisoryConversation;
	messages: AdvisoryConversationMessage[];
}

export type AssistantModality = 'TEXT' | 'VOICE' | 'CHIP';
export type AssistantKind = 'ANSWER' | 'CLARIFY' | 'PROPOSAL' | 'BLOCKED';
export type AssistantAnswerKind = 'GROUNDED' | 'FALLBACK' | 'ESCALATE' | 'REFUSED';

export interface AssistantAnswer {
	text: string;
	citations: unknown[];
	answerKind: AssistantAnswerKind;
	modelVersion?: string;
	promptVersion?: string;
	kbVersion?: string;
	quota?: QuotaState;
}

export interface AssistantClarificationOption {
	value: string;
	label: string;
}

export interface AssistantClarification {
	question: string;
	options: AssistantClarificationOption[];
}

export interface AssistantScreenContext {
	screen?: string;
	farmId?: string;
	siteId?: string;
	unitId?: string;
	speciesId?: string;
}

export interface SendAssistantMessageRequest {
	conversationId?: string;
	captureSessionId?: string;
	clientMessageId?: string;
	text?: string;
	transcript?: string;
	modality?: AssistantModality;
	screenContext?: AssistantScreenContext;
	choice?: { value: string; label?: string };
}

export interface AssistantUnderstanding {
	heard: string;
	understood: string;
	corrections: Array<{ from: string; to: string }>;
	unit?: { label: string; source: 'TEXT' | 'CONTEXT' };
}

export interface AssistantResponse {
	kind: AssistantKind;
	conversationId: string;
	messageId?: string;
	answerId?: string;
	answer?: AssistantAnswer;
	readAnswer?: AssistantAnswer;
	clarification?: AssistantClarification;
	captureSessionId?: string;
	draftVersion?: number;
	blockedReason?: string;
	policyVersion?: string;
	understanding?: AssistantUnderstanding;
}

export interface FarmProfileProvenanceEntry {
	path: string;
	value: unknown;
	source: string;
	status: string;
	confidence?: number;
	rawValue?: unknown;
	updatedAt?: string;
	updatedBy?: string;
}

export interface FarmLocation {
	provinceCode: string;
	communeCode: string;
}

export interface FarmProfileFarm {
	id: string;
	householdId: string;
	displayName: string;
	provinceCode: string | null;
	communeCode: string | null;
	type: string;
	status: string;
	isDefault: boolean;
	areaM2: number | null;
	purpose: string | null;
	soilType: string | null;
	soilNotes: string | null;
	baselineInputNote: string | null;
	expectedStartAt: string | null;
	waterSource: string | null;
	profileProvenance: FarmProfileProvenanceEntry[];
	profileVersion: number;
	updatedBy: string | null;
	createdAt: string;
	updatedAt: string;
	location: FarmLocation | null;
}

export interface FarmProfileUnit {
	id: string;
	siteId: string;
	domain: 'CROP' | 'LIVESTOCK' | 'AQUA' | string;
	speciesId: string | null;
	speciesLabel: string;
	catalogStatus: string;
	variety: string | null;
	purpose: string | null;
	startDate: string;
	plantingMethod: string | null;
	areaM2: number | null;
	plantCount: number | null;
	stockCount?: number | null;
	status: 'ACTIVE' | 'HARVESTED' | 'CLOSED' | string;
	createdAt: string;
	updatedAt: string;
}

export interface FarmProfileSite {
	id: string;
	farmId: string;
	type: string;
	name: string;
	areaM2: number | null;
	areaPrecision: string;
	status: string;
	createdAt: string;
	updatedAt: string;
	units: FarmProfileUnit[];
}

export interface FarmRecordEvent {
	id: string;
	householdId: string;
	unitId: string | null;
	siteId: string | null;
	eventType: string;
	occurredAt: string;
	timePrecision: string;
	source: string;
	payload: Record<string, unknown> | null;
	correctsEventId: string | null;
	createdAt: string;
}

export interface DiagnosisHealthCandidate {
	candidateId: string;
	profileId: string | null;
	knowledgeVersion: number | null;
	label: string;
	confidence: number;
	severity: string | null;
	observedSymptoms: string[];
	adviceRefs: string[];
	chemicalAllowed: boolean;
	rank: number;
}

export interface DiagnosisHealthFeedback {
	id: string;
	rating: DiagnosisRating | string;
	actualResult: string | null;
	note: string | null;
	createdAt: string;
}

export interface DiagnosisHealthCase {
	caseId: string;
	status: string;
	subjectDomain: string;
	unitId: string | null;
	siteId: string | null;
	originConversationId: string | null;
	selectedCandidateId: string | null;
	createdAt: string;
	completedAt: string | null;
	primaryCandidate: DiagnosisHealthCandidate | null;
	feedback: DiagnosisHealthFeedback | null;
}

export interface DiagnosisHealthSummary {
	totalCases: number;
	recentCaseCount: number;
	latestCaseId: string | null;
	latestStatus: string | null;
	latestAt: string | null;
	statusCounts: Record<string, number>;
	riskLevel: string;
	warnings: string[];
}

export interface DiagnosisHealthView {
	available: boolean;
	summary: DiagnosisHealthSummary;
	cases: DiagnosisHealthCase[];
}

export interface FarmProfilePlanTask {
	id: string;
	code?: string;
	title: string;
	status: string;
	dueOn: string;
	safetyRequired: boolean;
	unitId: string;
	completedEventId: string | null;
}

export interface FarmProfileActivePlan {
	id: string;
	unitId: string;
	templateId: string;
	templateVersion: number;
	startDate: string;
	status: string;
}

export interface FarmProfilePlanBlock {
	available: boolean;
	items: FarmProfilePlanTask[];
	activePlan: FarmProfileActivePlan | null;
	activePlans?: FarmProfileActivePlan[];
	tasks: FarmProfilePlanTask[];
}

export interface FarmProfileSafetyWindow {
	id?: string;
	windowId?: string;
	unitId: string;
	outputType?: string;
	productKey: string;
	safeFrom: string;
	status: string;
	withholdDays?: number;
	appliedAt?: string;
}

export interface FarmProfileLatestCheck {
	id: string;
	unitId?: string | null;
	checkType: string;
	actionType?: string | null;
	verdict: string;
	dataCompleteness: number | string;
	reasonCodes: string[];
	productKey?: string | null;
	createdAt: string;
}

export interface FarmProfileSafetyBlock {
	available: boolean;
	profile: Record<string, unknown> | null;
	status?: SafetyStatusResponse;
	items: unknown[];
	windows: FarmProfileSafetyWindow[];
	latestCheck: FarmProfileLatestCheck | null;
	/** Newest VietGAP checklist per crop or herd; missing in older cached profiles. */
	standards?: { unitId: string; passed: number; total: number; checkedAt: string }[];
	disclaimer?: string;
}

export interface GardenAreaSummary {
	gardenM2: number | null;
	allocatedM2: number;
	/** Null when the garden area is unknown; negative when over-allocated. */
	remainingM2: number | null;
	sitesWithoutArea: number;
}

export interface FarmUnitGrowth {
	unitId: string;
	speciesLabel: string;
	siteName: string;
	startDate: string;
	/** Negative when the crop is planned for a later day. */
	ageDays: number;
	hasPlan: boolean;
	canPlan: boolean;
	/** Null when no approved template covers this crop or animal. */
	growth: {
		estimated: true;
		ageDays: number;
		stages: { label: string; startDay: number }[];
		stageIndex: number;
		expectedHarvestDate: string | null;
	} | null;
}

export type HarvestSafetyStatus = 'CLEAR' | 'UNKNOWN' | 'WITHIN_WITHHOLD';

export interface FarmHarvestRecord {
	eventId: string;
	unitId: string;
	harvestedAt: string;
	timePrecision: string;
	quantity: number | null;
	quantityUnit: string | null;
	quantityApprox: boolean;
	quality: string | null;
	purpose: string | null;
	safety: HarvestSafetyStatus;
	safeFrom: string | null;
}

export interface FarmUnitHarvest {
	unitId: string;
	count: number;
	totals: { quantity: number; unit: string; approx: boolean }[];
	withoutQuantity: number;
	yieldKgPerM2: number | null;
	qualityCounts: Record<string, number>;
	safetyCounts: Record<HarvestSafetyStatus, number>;
	records: FarmHarvestRecord[];
}

export interface RecordHarvestRequest {
	id: string;
	unitId: string;
	harvestedAt: string;
	quantity?: number;
	quantityUnit?: string;
	quality?: string;
	purpose?: string;
	finished?: boolean;
	note?: string;
}

export interface RecordHarvestResponse {
	eventId: string;
	safety: { status: HarvestSafetyStatus; safeFrom: string | null } | null;
	completedTaskIds: string[];
	replayed: boolean;
}

export interface FarmProfileResponse {
	farm: FarmProfileFarm | null;
	sites: FarmProfileSite[];
	/** Missing in profiles cached offline by older versions. */
	areaSummary?: GardenAreaSummary;
	growth?: FarmUnitGrowth[];
	harvest?: { units: FarmUnitHarvest[] };
	care: FarmRecordEvent[];
	plan: FarmProfilePlanBlock;
	safety: FarmProfileSafetyBlock;
	health: DiagnosisHealthView;
}

export type FarmProfileSource = 'user_text' | 'user_voice' | 'user_chip';

export interface PatchFarmProfileRequest {
	profileVersion: number;
	displayName?: string;
	type?: string;
	status?: string;
	provinceCode?: string | null;
	communeCode?: string | null;
	areaM2?: number | null;
	purpose?: string | null;
	soilType?: string | null;
	soilNotes?: string | null;
	baselineInputNote?: string | null;
	expectedStartAt?: string | null;
	waterSource?: string | null;
	source?: FarmProfileSource;
}

export interface PatchProductionUnitRequest {
	domain?: 'CROP' | 'LIVESTOCK' | 'AQUA' | string;
	speciesId?: string | null;
	speciesLabel?: string;
	variety?: string | null;
	purpose?: string | null;
	plantingMethod?: string | null;
	startDate?: string | null;
	areaM2?: number | null;
	plantCount?: number | null;
	stockCount?: number | null;
	status?: string;
}

export interface PatchFarmSiteRequest {
	name?: string;
	type?: string;
	areaM2?: number | null;
	status?: string;
}

export interface CareTaskView {
	id: string;
	taskId: string;
	planId: string;
	unitId: string;
	title: string;
	taskType: string;
	instructions: string | null;
	dueDate: string;
	dueTime: string | null;
	status: string;
	safetyRequired: boolean;
	completedEventId: string | null;
	completedAt: string | null;
	skippedReason: string | null;
	version: number;
	unit: {
		id: string;
		speciesId: string | null;
		speciesLabel: string;
		siteId: string;
		siteName: string | null;
	} | null;
	plan: {
		id: string;
		status: string;
		unitId: string;
		templateId: string;
		templateVersion: number;
		startDate: string;
	} | null;
	createdAt: string;
	updatedAt: string;
}

export interface CarePlanView {
	id: string;
	planId: string;
	householdId: string;
	unitId: string;
	templateId: string;
	templateVersion: number;
	status: string;
	startDate: string;
	confirmedAt: string | null;
	createdAt: string;
	updatedAt: string;
	tasks: CareTaskView[];
}

export interface CarePlansResponse {
	items: CarePlanView[];
}

export interface SafetyWindowView {
	windowId: string;
	householdId: string;
	unitId: string;
	sourceEventId: string;
	outputType: string;
	productKey: string;
	productVersion: number;
	withholdDays: number;
	appliedAt: string;
	safeFrom: string;
	status: string;
	policyVersion: string;
	supersedesId: string | null;
	createdAt: string;
}

export interface SafetyStatusResponse {
	verdict: string;
	dataCompleteness: number;
	reasonCodes: string[];
	safeFrom?: string;
	remainingDays?: number;
	windows: SafetyWindowView[];
	warnings: Array<{ eventId: string; checkId?: string; reasonCodes: string[] }>;
	evidenceRefs: Array<Record<string, unknown>>;
	policyVersion: string;
	rulePackVersion: string;
	disclaimer?: string;
}

export type SafetyCheckType = 'PRE_ACTION' | 'PRE_HARVEST' | 'STANDARDS';
export type SafetyCheckVerdict = 'A' | 'B' | 'C';
export type SafetyCriteriaStatus = 'Đạt' | 'Thiếu' | 'Cần xác minh' | 'Chưa đủ dữ liệu';

export interface EvaluateSafetyCheckRequest {
	checkType: SafetyCheckType;
	unitId?: string;
	siteId?: string;
	outputType?: string;
	productKey?: string;
	productVersion?: number;
	quantity?: string;
	appliedAt?: string;
	doses?: string[];
	criteriaKey?: string;
	criteriaVersion?: number;
	actionType?: string;
}

export interface SafetyChecklistItem {
	key: string;
	title: string;
	description?: string;
	status: SafetyCriteriaStatus | string;
	reasonCodes: string[];
	evidenceRefs: Array<Record<string, unknown>>;
}

export interface SafetyCheckResponse {
	checkId: string;
	checkType: SafetyCheckType;
	verdict: SafetyCheckVerdict;
	dataCompleteness: number;
	reasonCodes: string[];
	safeFrom?: string;
	remainingDays?: number;
	appliedAt?: string;
	withholdDays?: number | null;
	productKey?: string | null;
	productVersion?: number | null;
	outputType?: string;
	evidenceRefs: Array<Record<string, unknown>>;
	policyVersion: string;
	rulePackVersion: string;
	disclaimer?: string;
	criteriaKey?: string;
	criteriaVersion?: number;
	checklist?: SafetyChecklistItem[];
}

export interface SpeechSynthesisRequest {
	text: string;
	voice?: string;
	speed?: number;
}

export interface SpeechSynthesisResponse {
	audio: {
		mediaId: string;
		mime: string;
		sizeBytes: number;
		ttlAt: string | null;
		url: string;
		urlExpiresAt: string;
	};
	cached: boolean;
	meta: Record<string, unknown>;
}

type JsonResponse<T> = {
	content: {
		'application/json': T;
	};
};

type CreatedResponse<T> = {
	content: {
		'application/json': T;
	};
};

export interface QuotaState {
	kind: 'QUESTION' | 'SCAN';
	used: number;
	limit: number | null;
	resetsOn: string | null;
}

export interface BillingPlanSummary {
	id: string;
	code: string;
	name: string;
	description: string | null;
	monthlyPriceVnd: number;
	questionLimit: number | null;
	scanLimit: number | null;
	status: 'DRAFT' | 'ACTIVE' | 'RETIRED';
}

export type BillingUsage = Record<'QUESTION' | 'SCAN', QuotaState>;

export interface BillingSnapshot {
	plan: BillingPlanSummary | null;
	subscription: { id: string; startsOn: string; expiresOn: string } | null;
	paidThrough: string | null;
	usage: BillingUsage;
}

export interface BillingPending {
	planId: string;
	planName: string;
	months: number;
	createdAt: string;
}

export interface BillingLastDecision {
	status: 'REJECTED' | 'CANCELED';
	note: string | null;
	decidedAt: string;
}

export interface BillingMeResponse extends BillingSnapshot {
	enforced: boolean;
	pending: BillingPending | null;
	lastDecision: BillingLastDecision | null;
}

export interface BillingStartPreview {
	startsOn: string;
	carriedMonths: number;
	dropsCurrentPlan: boolean;
}

export interface BillingPlanOption extends BillingPlanSummary {
	preview: BillingStartPreview;
}

export interface BillingPaymentInfo {
	bankName: string;
	accountNumber: string;
	accountHolder: string;
	transferContent: string;
}

export interface BillingPlansResponse {
	plans: BillingPlanOption[];
	payment: BillingPaymentInfo | null;
}

export interface CreateBillingRequest {
	planId: string;
	months: number;
}

export interface BillingRequestResult {
	id: string;
	planId: string;
	planName: string;
	months: number;
	priceVnd: number;
	status: 'PENDING' | 'ACTIVE' | 'REJECTED' | 'CANCELED';
	createdAt: string;
}

export interface paths {
	'/auth/register': {
		post: {
			requestBody: JsonResponse<RegisterRequest>;
			responses: {
				201: JsonResponse<AuthResponse>;
				400: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/auth/login': {
		post: {
			requestBody: JsonResponse<LoginRequest>;
			responses: {
				200: JsonResponse<AuthResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/auth/refresh': {
		post: {
			responses: {
				200: JsonResponse<AuthTokens>;
				401: JsonResponse<ApiErrorBody>;
				403: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/auth/logout': {
		post: {
			responses: {
				204: CreatedResponse<never>;
				403: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/auth/csrf': {
		get: {
			responses: {
				200: JsonResponse<{ csrfToken: string | null }>;
			};
		};
	};
	'/auth/me': {
		get: {
			responses: {
				200: JsonResponse<MeResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/households/me': {
		get: {
			responses: {
				200: JsonResponse<HouseholdResponse>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
		patch: {
			requestBody: JsonResponse<UpdateHouseholdRequest>;
			responses: {
				200: JsonResponse<HouseholdRecord>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/households/me/preferences': {
		patch: {
			requestBody: JsonResponse<UpdatePreferencesRequest>;
			responses: {
				200: JsonResponse<HouseholdRecord>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/sessions': {
		post: {
			requestBody: JsonResponse<CreateCaptureSessionRequest>;
			responses: {
				201: JsonResponse<CaptureSessionResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/sessions/{id}': {
		get: {
			parameters: {
				path: { id: string };
			};
			responses: {
				200: JsonResponse<CaptureSessionResponse>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/sessions/{id}/turns': {
		post: {
			parameters: {
				path: { id: string };
			};
			requestBody: JsonResponse<SubmitCaptureTurnRequest>;
			responses: {
				201: JsonResponse<CaptureSessionResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/sessions/{id}/correct-field': {
		post: {
			parameters: {
				path: { id: string };
			};
			requestBody: JsonResponse<CorrectCaptureFieldRequest>;
			responses: {
				201: JsonResponse<CaptureSessionResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/sessions/{id}/confirm': {
		post: {
			parameters: {
				path: { id: string };
			};
			requestBody: JsonResponse<ConfirmCaptureRequest>;
			responses: {
				201: JsonResponse<CaptureCommitResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/sessions/{id}/cancel': {
		post: {
			parameters: {
				path: { id: string };
			};
			responses: {
				200: JsonResponse<CaptureSessionResponse>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/weather/current': {
		get: {
			parameters?: {
				query?: {
					provinceCode?: string;
					communeCode?: string;
					latitude?: number;
					longitude?: number;
				};
			};
			responses: {
				200: JsonResponse<WeatherCurrentResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/news': {
		get: {
			parameters?: {
				query?: { category?: string; regionCode?: string; limit?: number };
			};
			responses: {
				200: JsonResponse<NewsArticleSummary[]>;
				400: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/news/{slug}': {
		get: {
			parameters: { path: { slug: string } };
			responses: {
				200: JsonResponse<NewsArticleDetail>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/notifications': {
		get: {
			responses: {
				200: JsonResponse<NotificationsResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
		delete: {
			parameters?: {
				query?: { tab?: NotificationTabApi };
			};
			responses: {
				200: JsonResponse<{ deleted: number }>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/notifications/{id}/read': {
		patch: {
			parameters: { path: { id: string } };
			responses: {
				200: JsonResponse<NotificationRecord>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/notifications/read-all': {
		post: {
			parameters?: {
				query?: { tab?: NotificationTabApi };
			};
			responses: {
				200: JsonResponse<{ updated: number }>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/notifications/push/config': {
		get: {
			responses: {
				200: JsonResponse<PushConfigResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/notifications/push/subscribe': {
		post: {
			requestBody: { content: { 'application/json': PushSubscribeRequest } };
			responses: {
				200: JsonResponse<PushSubscribeResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/notifications/push/unsubscribe': {
		post: {
			requestBody: { content: { 'application/json': { endpoint: string } } };
			responses: {
				200: JsonResponse<PushUnsubscribeResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/care/today': {
		get: {
			responses: {
				200: JsonResponse<CareTodayResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/care/tasks/{id}/complete': {
		post: {
			parameters: { path: { id: string } };
			requestBody: JsonResponse<CompleteCareTaskRequest>;
			responses: {
				200: JsonResponse<CompleteCareTaskResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/care/tasks/{id}/skip': {
		post: {
			parameters: { path: { id: string } };
			requestBody: JsonResponse<SkipCareTaskRequest>;
			responses: {
				200: JsonResponse<CareTaskApiItem>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/care/tasks/{id}/reschedule': {
		post: {
			parameters: { path: { id: string } };
			requestBody: JsonResponse<RescheduleCareTaskRequest>;
			responses: {
				200: JsonResponse<CareTaskApiItem>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/advisory/questions': {
		post: {
			requestBody: JsonResponse<AskAdvisoryQuestionRequest>;
			responses: {
				201: JsonResponse<AskAdvisoryQuestionResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/advisory/answers/{answerId}/feedback': {
		post: {
			parameters: {
				path: { answerId: string };
			};
			requestBody: JsonResponse<SubmitAdvisoryFeedbackRequest>;
			responses: {
				201: JsonResponse<AdvisoryFeedback>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/advisory/conversations': {
		get: {
			responses: {
				200: JsonResponse<AdvisoryConversation[]>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
		post: {
			responses: {
				201: JsonResponse<AdvisoryConversation>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/advisory/conversations/{id}': {
		get: {
			parameters: {
				path: { id: string };
			};
			responses: {
				200: JsonResponse<AdvisoryConversationDetail>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/advisory/conversations/{id}/close': {
		post: {
			parameters: {
				path: { id: string };
			};
			responses: {
				200: JsonResponse<AdvisoryConversation>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/assistant/messages': {
		post: {
			requestBody: JsonResponse<SendAssistantMessageRequest>;
			responses: {
				200: JsonResponse<AssistantResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/speech/tts': {
		post: {
			requestBody: JsonResponse<SpeechSynthesisRequest>;
			responses: {
				200: JsonResponse<SpeechSynthesisResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				503: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/diagnosis/cases': {
		post: {
			requestBody: JsonResponse<CreateDiagnosisCaseRequest>;
			responses: {
				201: JsonResponse<DiagnosisCaseResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				422: JsonResponse<ApiErrorBody>;
			};
		};
		get: {
			responses: {
				200: JsonResponse<DiagnosisCaseResponse[]>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/diagnosis/cases/{id}': {
		get: {
			parameters: { path: { id: string } };
			responses: {
				200: JsonResponse<DiagnosisCaseResponse>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/diagnosis/cases/{id}/feedback': {
		post: {
			parameters: { path: { id: string } };
			requestBody: JsonResponse<DiagnosisFeedbackRequest>;
			responses: {
				201: JsonResponse<DiagnosisFeedbackResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/diagnosis/cases/{id}/selected-candidate': {
		patch: {
			parameters: { path: { id: string } };
			requestBody: JsonResponse<{ selectedCandidateId: string }>;
			responses: {
				200: JsonResponse<DiagnosisCaseResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/farm-records/profile': {
		get: {
			responses: {
				200: JsonResponse<FarmProfileResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
		patch: {
			requestBody: JsonResponse<PatchFarmProfileRequest>;
			responses: {
				200: JsonResponse<FarmProfileFarm>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/farm-records/units/{id}': {
		patch: {
			parameters: { path: { id: string } };
			requestBody: JsonResponse<PatchProductionUnitRequest>;
			responses: {
				200: JsonResponse<FarmProfileUnit>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/farm-records/sites/{id}': {
		patch: {
			parameters: { path: { id: string } };
			requestBody: JsonResponse<PatchFarmSiteRequest>;
			responses: {
				200: JsonResponse<FarmProfileSite>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/care/plans': {
		get: {
			responses: {
				200: JsonResponse<CarePlansResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/safety/status': {
		get: {
			responses: {
				200: JsonResponse<SafetyStatusResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/safety/checks': {
		post: {
			requestBody: JsonResponse<EvaluateSafetyCheckRequest>;
			responses: {
				201: JsonResponse<SafetyCheckResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/harvests': {
		post: {
			requestBody: JsonResponse<RecordHarvestRequest>;
			responses: {
				201: JsonResponse<RecordHarvestResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/capture/care-tasks/{taskId}/application': {
		post: {
			parameters: { path: { taskId: string } };
			requestBody: JsonResponse<RecordCareTaskApplicationRequest>;
			responses: {
				201: JsonResponse<RecordCareTaskApplicationResponse>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
				422: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/knowledge/products': {
		get: {
			responses: {
				200: JsonResponse<ApprovedProductApi[]>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/billing/me': {
		get: {
			responses: {
				200: JsonResponse<BillingMeResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/billing/plans': {
		get: {
			responses: {
				200: JsonResponse<BillingPlansResponse>;
				401: JsonResponse<ApiErrorBody>;
			};
		};
	};
	'/billing/requests': {
		post: {
			requestBody: JsonResponse<CreateBillingRequest>;
			responses: {
				201: JsonResponse<BillingRequestResult>;
				400: JsonResponse<ApiErrorBody>;
				401: JsonResponse<ApiErrorBody>;
				404: JsonResponse<ApiErrorBody>;
				409: JsonResponse<ApiErrorBody>;
			};
		};
	};
}
