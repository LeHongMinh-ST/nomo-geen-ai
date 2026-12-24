import createClient from 'openapi-fetch';
import { parseHouseholdGoalList, parseSensitiveGroupList } from '../household-profile';
import { clearCsrfToken, getCsrfToken, setCsrfToken } from './csrf';
import { ApiError, apiErrorFromBody, toApiError } from './errors';
import { clearAccessToken, getAccessToken, setAccessToken } from './token-store';
import type {
	AdvisoryConversation,
	AdvisoryConversationDetail,
	AdvisoryFeedback,
	ApprovedProductApi,
	AskAdvisoryQuestionRequest,
	AskAdvisoryQuestionResponse,
	AssistantResponse,
	AuthResponse,
	AuthTokens,
	BillingMeResponse,
	BillingPlansResponse,
	BillingRequestResult,
	CaptureCommitResponse,
	CaptureSessionResponse,
	CarePlansResponse,
	CareTaskApiItem,
	CareTodayResponse,
	CompleteCareTaskRequest,
	CompleteCareTaskResponse,
	ConfirmCaptureRequest,
	CorrectCaptureFieldRequest,
	CreateBillingRequest,
	CreateCaptureSessionRequest,
	CreateDiagnosisCaseRequest,
	DiagnosisCaseResponse,
	DiagnosisFeedbackRequest,
	DiagnosisFeedbackResponse,
	EvaluateSafetyCheckRequest,
	FarmProfileFarm,
	FarmProfileResponse,
	HouseholdProfile,
	HouseholdResponse,
	LoginRequest,
	MediaAssetResponse,
	MediaSignedUrlResponse,
	MeResponse,
	NewsArticleDetail,
	NewsArticleSummary,
	NotificationRecord,
	NotificationsResponse,
	NotificationTabApi,
	PatchFarmProfileRequest,
	PatchFarmSiteRequest,
	PatchProductionUnitRequest,
	PushConfigResponse,
	PushSubscribeRequest,
	PushSubscribeResponse,
	PushUnsubscribeResponse,
	paths,
	RecordCareTaskApplicationRequest,
	RecordCareTaskApplicationResponse,
	RecordHarvestRequest,
	RecordHarvestResponse,
	RegisterRequest,
	RescheduleCareTaskRequest,
	SafetyCheckResponse,
	SafetyStatusResponse,
	SendAssistantMessageRequest,
	SkipCareTaskRequest,
	SpeechAsrStatusResponse,
	SpeechSynthesisRequest,
	SpeechSynthesisResponse,
	SpeechTranscriptionResponse,
	SpeechTtsStatusResponse,
	SubmitAdvisoryFeedbackRequest,
	SubmitCaptureTurnRequest,
	UpdateHouseholdRequest,
	UpdatePreferencesRequest,
	WeatherCurrentQuery,
	WeatherCurrentResponse,
} from './types';

const NON_REFRESHABLE_PATHS = ['/auth/login', '/auth/register', '/auth/refresh'];

type RefreshResult = { ok: true; tokens: AuthTokens } | { ok: false; error: ApiError };

export interface ApiClientOptions {
	baseUrl: string;
	/** Injectable fetch for unit tests; defaults to globalThis.fetch. */
	fetchImpl?: (request: Request) => Promise<Response>;
	onUnauthorized?: () => void;
}

export interface ApiClient {
	setUnauthorizedHandler(handler?: () => void): void;
	refresh(): Promise<AuthTokens>;
	login(body: LoginRequest): Promise<AuthResponse>;
	register(body: RegisterRequest): Promise<AuthResponse>;
	logout(): Promise<void>;
	me(): Promise<MeResponse>;
	getHousehold(): Promise<HouseholdResponse>;
	updateHousehold(body: UpdateHouseholdRequest): Promise<HouseholdProfile>;
	updatePreferences(body: UpdatePreferencesRequest): Promise<HouseholdProfile>;
	createCaptureSession(body?: CreateCaptureSessionRequest): Promise<CaptureSessionResponse>;
	getCaptureSession(sessionId: string): Promise<CaptureSessionResponse>;
	submitCaptureTurn(
		sessionId: string,
		body: SubmitCaptureTurnRequest,
	): Promise<CaptureSessionResponse>;
	correctCaptureField(
		sessionId: string,
		body: CorrectCaptureFieldRequest,
	): Promise<CaptureSessionResponse>;
	confirmCapture(sessionId: string, body: ConfirmCaptureRequest): Promise<CaptureCommitResponse>;
	cancelCapture(sessionId: string): Promise<CaptureSessionResponse>;
	transcribeAudio(audio: Blob, filename?: string): Promise<SpeechTranscriptionResponse>;
	getAsrStatus(): Promise<SpeechAsrStatusResponse>;
	getTtsStatus(): Promise<SpeechTtsStatusResponse>;
	synthesizeSpeech(body: SpeechSynthesisRequest): Promise<SpeechSynthesisResponse>;
	/** With `onPartial` the answer so far is reported while it is being written. */
	sendAssistantMessage(
		body: SendAssistantMessageRequest,
		onPartial?: (text: string) => void,
	): Promise<AssistantResponse>;
	askAdvisoryQuestion(body: AskAdvisoryQuestionRequest): Promise<AskAdvisoryQuestionResponse>;
	submitAdvisoryFeedback(
		answerId: string,
		body: SubmitAdvisoryFeedbackRequest,
	): Promise<AdvisoryFeedback>;
	listAdvisoryConversations(): Promise<AdvisoryConversation[]>;
	createAdvisoryConversation(): Promise<AdvisoryConversation>;
	getAdvisoryConversation(id: string): Promise<AdvisoryConversationDetail>;
	closeAdvisoryConversation(id: string): Promise<AdvisoryConversation>;
	currentWeather(query?: WeatherCurrentQuery): Promise<WeatherCurrentResponse>;
	listNews(query?: {
		category?: string;
		regionCode?: string;
		limit?: number;
	}): Promise<NewsArticleSummary[]>;
	getNews(slug: string): Promise<NewsArticleDetail>;
	listNotifications(): Promise<NotificationsResponse>;
	markNotificationRead(id: string): Promise<NotificationRecord>;
	markAllNotificationsRead(tab?: NotificationTabApi): Promise<{ updated: number }>;
	deleteAllNotifications(tab?: NotificationTabApi): Promise<{ deleted: number }>;
	getPushConfig(): Promise<PushConfigResponse>;
	subscribePush(body: PushSubscribeRequest): Promise<PushSubscribeResponse>;
	unsubscribePush(endpoint: string): Promise<PushUnsubscribeResponse>;
	getCareToday(): Promise<CareTodayResponse>;
	completeCareTask(
		taskId: string,
		body?: CompleteCareTaskRequest,
	): Promise<CompleteCareTaskResponse>;
	recordHarvest(body: RecordHarvestRequest): Promise<RecordHarvestResponse>;
	recordCareTaskApplication(
		taskId: string,
		body: RecordCareTaskApplicationRequest,
	): Promise<RecordCareTaskApplicationResponse>;
	skipCareTask(taskId: string, body?: SkipCareTaskRequest): Promise<CareTaskApiItem>;
	rescheduleCareTask(taskId: string, body: RescheduleCareTaskRequest): Promise<CareTaskApiItem>;
	uploadMediaAsset(
		file: Blob,
		filename?: string,
		purpose?: 'DIAGNOSIS_PHOTO',
	): Promise<MediaAssetResponse>;
	getMediaSignedUrl(mediaId: string): Promise<MediaSignedUrlResponse>;
	createDiagnosisCase(body: CreateDiagnosisCaseRequest): Promise<DiagnosisCaseResponse>;
	listDiagnosisCases(): Promise<DiagnosisCaseResponse[]>;
	getDiagnosisCase(caseId: string): Promise<DiagnosisCaseResponse>;
	selectDiagnosisCandidate(
		caseId: string,
		selectedCandidateId: string,
	): Promise<DiagnosisCaseResponse>;
	submitDiagnosisFeedback(
		caseId: string,
		body: DiagnosisFeedbackRequest,
	): Promise<DiagnosisFeedbackResponse>;
	listApprovedProducts(): Promise<ApprovedProductApi[]>;
	getFarmProfile(): Promise<FarmProfileResponse>;
	patchFarmProfile(body: PatchFarmProfileRequest): Promise<FarmProfileFarm>;
	patchProductionUnit(unitId: string, body: PatchProductionUnitRequest): Promise<unknown>;
	patchFarmSite(siteId: string, body: PatchFarmSiteRequest): Promise<unknown>;
	getCarePlans(): Promise<CarePlansResponse>;
	getSafetyStatus(): Promise<SafetyStatusResponse>;
	evaluateSafetyCheck(body: EvaluateSafetyCheckRequest): Promise<SafetyCheckResponse>;
	getBillingMe(): Promise<BillingMeResponse>;
	getBillingPlans(): Promise<BillingPlansResponse>;
	createBillingRequest(body: CreateBillingRequest): Promise<BillingRequestResult>;
}

type ApiResult<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

async function unwrap<T>(promise: ApiResult<T>): Promise<T> {
	let result: { data?: T; error?: unknown; response: Response };
	try {
		result = await promise;
	} catch (error) {
		throw toApiError(error);
	}
	if (result.error !== undefined || !result.response.ok) {
		throw apiErrorFromBody(result.error, result.response.status);
	}
	return result.data as T;
}

/**
 * Build the multipart body ourselves instead of relying on FormData. iOS 26
 * WebKit can drop or mislabel the Content-Type of a FormData upload wrapped in
 * a Request (Fastify then answers 415 Unsupported Media Type) when the File
 * comes from the photo picker or an IndexedDB restore. An explicit body and
 * Content-Type header keep the upload valid on every client.
 */
async function buildMultipartUpload(
	blob: Blob,
	filename: string,
	fieldName = 'file',
): Promise<{ body: Blob; contentType: string }> {
	const bytes = await blob.arrayBuffer();
	const boundary = `----NomoGreen${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
	const partType = blob.type || 'application/octet-stream';
	const safeFilename = filename.replace(/[\\r\\n"]/g, '_');
	const head = `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${safeFilename}"\r\nContent-Type: ${partType}\r\n\r\n`;
	const tail = `\r\n--${boundary}--\r\n`;
	const contentType = `multipart/form-data; boundary=${boundary}`;
	return {
		body: new Blob([head, bytes, tail], { type: contentType }),
		contentType,
	};
}

type AssistantStreamEvent =
	| { type: 'partial'; text: string }
	| { type: 'done'; response: AssistantResponse }
	| { type: 'error'; error: unknown };

async function readAssistantStream(
	body: ReadableStream<Uint8Array>,
	onPartial: (text: string) => void,
): Promise<AssistantResponse> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	for (;;) {
		let chunk: ReadableStreamReadResult<Uint8Array>;
		try {
			chunk = await reader.read();
		} catch {
			break;
		}
		if (chunk.done) break;
		buffer += decoder.decode(chunk.value, { stream: true });
		const events = buffer.split('\n\n');
		buffer = events.pop() ?? '';
		for (const raw of events) {
			if (!raw.startsWith('data:')) continue;
			const event = JSON.parse(raw.slice(5)) as AssistantStreamEvent;
			if (event.type === 'done') return event.response;
			if (event.type === 'error') throw apiErrorFromBody(event.error, 500);
			if (event.type === 'partial') onPartial(event.text);
		}
	}
	// Đứt mạng giữa chừng: báo như lỗi mạng để người dùng bấm thử lại.
	throw toApiError(new TypeError('assistant stream ended early'));
}

function canonicalHouseholdLists(rawGoals: unknown, rawSensitiveGroups: unknown) {
	const goals = parseHouseholdGoalList(rawGoals);
	const sensitiveGroups = parseSensitiveGroupList(rawSensitiveGroups);
	return {
		goals: goals.ok ? goals.values : [],
		sensitiveGroups: sensitiveGroups.ok ? sensitiveGroups.values : [],
	};
}

/** Normalize goals/sensitiveGroups for API responses and cached sessions. */
export function normalizeHouseholdProfile(profile: HouseholdProfile): HouseholdProfile {
	return {
		...profile,
		reminderEnabled: profile.reminderEnabled ?? true,
		quietHoursStart: profile.quietHoursStart ?? null,
		quietHoursEnd: profile.quietHoursEnd ?? null,
		...canonicalHouseholdLists(profile.goals, profile.sensitiveGroups),
	};
}

/** Map raw Prisma household to the client-facing profile shape. */
export function toHouseholdProfile(record: HouseholdRecordLike): HouseholdProfile {
	return {
		householdId: record.id,
		displayName: record.displayName,
		provinceCode: record.provinceCode,
		communeCode: record.communeCode,
		textScale: record.textScale,
		voiceEnabled: record.voiceEnabled,
		notifyWeather: record.notifyWeather,
		notifyDiagnosis: record.notifyDiagnosis,
		notifyCapture: record.notifyCapture,
		reminderEnabled: record.reminderEnabled ?? true,
		quietHoursStart: record.quietHoursStart ?? null,
		quietHoursEnd: record.quietHoursEnd ?? null,
		...canonicalHouseholdLists(record.goals, record.sensitiveGroups),
	};
}

interface HouseholdRecordLike {
	id: string;
	displayName: string;
	provinceCode: string;
	communeCode: string;
	textScale: string;
	voiceEnabled: boolean;
	notifyWeather: boolean;
	notifyDiagnosis: boolean;
	notifyCapture: boolean;
	reminderEnabled?: boolean;
	quietHoursStart?: string | null;
	quietHoursEnd?: string | null;
	goals?: unknown;
	sensitiveGroups?: unknown;
}

export function createApiClient({
	baseUrl: rawBaseUrl,
	fetchImpl = (request) => globalThis.fetch(request),
	onUnauthorized,
}: ApiClientOptions): ApiClient {
	const baseUrl = rawBaseUrl.replace(/\/+$/, '');
	let unauthorizedHandler = onUnauthorized;
	let refreshInFlight: Promise<RefreshResult> | null = null;

	async function apiErrorFromResponse(response: Response): Promise<ApiError> {
		let body: unknown;
		try {
			body = await response.json();
		} catch {
			body = undefined;
		}
		return apiErrorFromBody(body, response.status);
	}

	async function readResponse<T>(response: Response): Promise<T> {
		if (!response.ok) throw await apiErrorFromResponse(response);
		if (response.status === 204) return undefined as T;
		return (await response.json()) as T;
	}

	function csrfRequestHeaders(csrfToken: string | null): Record<string, string> {
		return csrfToken ? { 'x-csrf-token': csrfToken } : {};
	}

	async function fetchCsrfToken(): Promise<string | null> {
		try {
			const response = await fetchImpl(
				new Request(`${baseUrl}/auth/csrf`, {
					method: 'GET',
					credentials: 'include',
					cache: 'no-store',
				}),
			);
			if (!response.ok) return null;
			const data = (await response.json()) as { csrfToken?: unknown };
			if (typeof data.csrfToken !== 'string' || !data.csrfToken) return null;
			setCsrfToken(data.csrfToken);
			return data.csrfToken;
		} catch {
			return null;
		}
	}

	function sendAuthMutation(path: string, csrfToken: string | null): Promise<Response> {
		return fetchImpl(
			new Request(`${baseUrl}${path}`, {
				method: 'POST',
				credentials: 'include',
				headers: csrfRequestHeaders(csrfToken),
			}),
		);
	}

	async function performRefresh(): Promise<RefreshResult> {
		try {
			let response = await sendAuthMutation('/auth/refresh', getCsrfToken());
			if (response.status === 403) {
				// The CSRF cookie may not be readable by this origin (cross-subdomain
				// deployment). Ask the API for the cookie value it holds and retry once.
				const recovered = await fetchCsrfToken();
				if (recovered) response = await sendAuthMutation('/auth/refresh', recovered);
			}
			if (!response.ok) return { ok: false, error: await apiErrorFromResponse(response) };
			const tokens = (await response.json()) as Partial<AuthTokens>;
			if (typeof tokens.accessToken !== 'string' || !tokens.accessToken) {
				return {
					ok: false,
					error: new ApiError(
						'INVALID_REFRESH_RESPONSE',
						'Không thể khôi phục phiên đăng nhập.',
						0,
					),
				};
			}
			setAccessToken(tokens.accessToken);
			if (typeof tokens.csrfToken === 'string' && tokens.csrfToken) {
				setCsrfToken(tokens.csrfToken);
			}
			return { ok: true, tokens: tokens as AuthTokens };
		} catch (error) {
			return { ok: false, error: toApiError(error) };
		}
	}

	function withAuthLock<T>(operation: () => Promise<T>): Promise<T> {
		const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
		return locks?.request ? locks.request('nomogreen-auth-refresh', operation) : operation();
	}

	function runRefresh(): Promise<RefreshResult> {
		if (refreshInFlight) return refreshInFlight;
		const tracked = withAuthLock(performRefresh).then(
			(result) => {
				refreshInFlight = null;
				return result;
			},
			(error) => {
				refreshInFlight = null;
				return { ok: false as const, error: toApiError(error) };
			},
		);
		refreshInFlight = tracked;
		return tracked;
	}

	function withAuth(request: Request, token: string | null): Request {
		if (token) request.headers.set('authorization', `Bearer ${token}`);
		return request;
	}

	async function apiFetch(request: Request): Promise<Response> {
		const pathname = new URL(request.url).pathname;
		const skipRefresh = NON_REFRESHABLE_PATHS.some((path) => pathname.endsWith(path));
		const retryTemplate = request.clone();
		withAuth(request, getAccessToken());

		let response: Response;
		try {
			response = await fetchImpl(request);
		} catch (error) {
			throw toApiError(error);
		}

		if (response.status !== 401 || skipRefresh) return response;

		const refreshed = await runRefresh();
		if (refreshed.ok) {
			const retry = withAuth(retryTemplate, getAccessToken());
			let retryResponse: Response;
			try {
				retryResponse = await fetchImpl(retry);
			} catch (error) {
				throw toApiError(error);
			}
			if (retryResponse.status === 401) {
				clearAccessToken();
				unauthorizedHandler?.();
			}
			return retryResponse;
		}

		clearAccessToken();
		// Only a real auth rejection ends the session; network/5xx/CSRF errors
		// stay recoverable and keep the cached profile alive.
		if (refreshed.error.status === 401) unauthorizedHandler?.();
		return response;
	}

	const client = createClient<paths>({
		baseUrl,
		fetch: apiFetch,
		credentials: 'include',
	});

	return {
		setUnauthorizedHandler(handler?: () => void) {
			unauthorizedHandler = handler;
		},
		async refresh(): Promise<AuthTokens> {
			const result = await runRefresh();
			if (!result.ok) {
				clearAccessToken();
				throw result.error;
			}
			return result.tokens;
		},
		async login(body: LoginRequest): Promise<AuthResponse> {
			const result = await unwrap(client.POST('/auth/login', { body }));
			setAccessToken(result.accessToken);
			if (result.csrfToken) setCsrfToken(result.csrfToken);
			return result;
		},
		async register(body: RegisterRequest): Promise<AuthResponse> {
			const result = await unwrap(client.POST('/auth/register', { body }));
			setAccessToken(result.accessToken);
			if (result.csrfToken) setCsrfToken(result.csrfToken);
			return result;
		},
		async logout(): Promise<void> {
			try {
				await withAuthLock(async () => {
					let response = await sendAuthMutation('/auth/logout', getCsrfToken());
					if (response.status === 403) {
						const recovered = await fetchCsrfToken();
						if (recovered) response = await sendAuthMutation('/auth/logout', recovered);
					}
					if (!response.ok) throw await apiErrorFromResponse(response);
				});
			} finally {
				clearAccessToken();
				clearCsrfToken();
			}
		},
		me(): Promise<MeResponse> {
			return unwrap(client.GET('/auth/me'));
		},
		async getHousehold(): Promise<HouseholdResponse> {
			const response = await unwrap(client.GET('/households/me'));
			return { ...response, household: { ...response.household } };
		},
		async updateHousehold(body: UpdateHouseholdRequest): Promise<HouseholdProfile> {
			const record = await unwrap(client.PATCH('/households/me', { body }));
			return toHouseholdProfile(record);
		},
		async updatePreferences(body: UpdatePreferencesRequest): Promise<HouseholdProfile> {
			const record = await unwrap(client.PATCH('/households/me/preferences', { body }));
			return toHouseholdProfile(record);
		},
		createCaptureSession(body: CreateCaptureSessionRequest = {}): Promise<CaptureSessionResponse> {
			return unwrap(client.POST('/capture/sessions', { body }));
		},
		getCaptureSession(sessionId: string): Promise<CaptureSessionResponse> {
			return unwrap(client.GET('/capture/sessions/{id}', { params: { path: { id: sessionId } } }));
		},
		submitCaptureTurn(
			sessionId: string,
			body: SubmitCaptureTurnRequest,
		): Promise<CaptureSessionResponse> {
			return unwrap(
				client.POST('/capture/sessions/{id}/turns', {
					params: { path: { id: sessionId } },
					body,
				}),
			);
		},
		correctCaptureField(
			sessionId: string,
			body: CorrectCaptureFieldRequest,
		): Promise<CaptureSessionResponse> {
			return unwrap(
				client.POST('/capture/sessions/{id}/correct-field', {
					params: { path: { id: sessionId } },
					body,
				}),
			);
		},
		confirmCapture(sessionId: string, body: ConfirmCaptureRequest): Promise<CaptureCommitResponse> {
			return unwrap(
				client.POST('/capture/sessions/{id}/confirm', {
					params: { path: { id: sessionId } },
					body,
				}),
			);
		},
		cancelCapture(sessionId: string): Promise<CaptureSessionResponse> {
			return unwrap(
				client.POST('/capture/sessions/{id}/cancel', {
					params: { path: { id: sessionId } },
				}),
			);
		},
		async transcribeAudio(audio: Blob, filename?: string): Promise<SpeechTranscriptionResponse> {
			const extension = audio.type.includes('wav')
				? 'wav'
				: audio.type.includes('mpeg')
					? 'mp3'
					: audio.type.includes('mp4')
						? 'm4a'
						: audio.type.includes('ogg')
							? 'ogg'
							: 'webm';
			const upload = await buildMultipartUpload(audio, filename ?? `capture-audio.${extension}`);
			const request = new Request(`${baseUrl}/speech/asr/upload`, {
				method: 'POST',
				headers: { 'content-type': upload.contentType },
				body: upload.body,
				credentials: 'include',
			});
			const response = await apiFetch(request);
			return readResponse<SpeechTranscriptionResponse>(response);
		},
		async getAsrStatus(): Promise<SpeechAsrStatusResponse> {
			const response = await apiFetch(
				new Request(`${baseUrl}/speech/asr/status`, { credentials: 'include' }),
			);
			return readResponse<SpeechAsrStatusResponse>(response);
		},
		async getTtsStatus(): Promise<SpeechTtsStatusResponse> {
			const response = await apiFetch(
				new Request(`${baseUrl}/speech/tts/status`, { credentials: 'include' }),
			);
			return readResponse<SpeechTtsStatusResponse>(response);
		},
		currentWeather(query?: WeatherCurrentQuery): Promise<WeatherCurrentResponse> {
			return unwrap(
				client.GET('/weather/current', query ? { params: { query: { ...query } } } : undefined),
			);
		},
		listNews(query?: {
			category?: string;
			regionCode?: string;
			limit?: number;
		}): Promise<NewsArticleSummary[]> {
			return unwrap(client.GET('/news', query ? { params: { query } } : undefined));
		},
		getNews(slug: string): Promise<NewsArticleDetail> {
			return unwrap(client.GET('/news/{slug}', { params: { path: { slug } } }));
		},
		listNotifications(): Promise<NotificationsResponse> {
			return unwrap(client.GET('/notifications'));
		},
		markNotificationRead(id: string): Promise<NotificationRecord> {
			return unwrap(client.PATCH('/notifications/{id}/read', { params: { path: { id } } }));
		},
		markAllNotificationsRead(tab: NotificationTabApi = 'all'): Promise<{ updated: number }> {
			return unwrap(
				client.POST('/notifications/read-all', {
					params: { query: { tab } },
				}),
			);
		},
		deleteAllNotifications(tab: NotificationTabApi = 'all'): Promise<{ deleted: number }> {
			return unwrap(
				client.DELETE('/notifications', {
					params: { query: { tab } },
				}),
			);
		},
		getPushConfig(): Promise<PushConfigResponse> {
			return unwrap(client.GET('/notifications/push/config'));
		},
		subscribePush(body: PushSubscribeRequest): Promise<PushSubscribeResponse> {
			return unwrap(client.POST('/notifications/push/subscribe', { body }));
		},
		unsubscribePush(endpoint: string): Promise<PushUnsubscribeResponse> {
			return unwrap(client.POST('/notifications/push/unsubscribe', { body: { endpoint } }));
		},
		getCareToday(): Promise<CareTodayResponse> {
			return unwrap(client.GET('/care/today'));
		},
		completeCareTask(
			taskId: string,
			body: CompleteCareTaskRequest = {},
		): Promise<CompleteCareTaskResponse> {
			return unwrap(
				client.POST('/care/tasks/{id}/complete', {
					params: { path: { id: taskId } },
					body,
				}),
			);
		},
		recordHarvest(body: RecordHarvestRequest): Promise<RecordHarvestResponse> {
			return unwrap(client.POST('/capture/harvests', { body }));
		},
		recordCareTaskApplication(
			taskId: string,
			body: RecordCareTaskApplicationRequest,
		): Promise<RecordCareTaskApplicationResponse> {
			return unwrap(
				client.POST('/capture/care-tasks/{taskId}/application', {
					params: { path: { taskId } },
					body,
				}),
			);
		},
		skipCareTask(taskId: string, body: SkipCareTaskRequest = {}): Promise<CareTaskApiItem> {
			return unwrap(
				client.POST('/care/tasks/{id}/skip', {
					params: { path: { id: taskId } },
					body,
				}),
			);
		},
		rescheduleCareTask(taskId: string, body: RescheduleCareTaskRequest): Promise<CareTaskApiItem> {
			return unwrap(
				client.POST('/care/tasks/{id}/reschedule', {
					params: { path: { id: taskId } },
					body,
				}),
			);
		},
		async synthesizeSpeech(body: SpeechSynthesisRequest): Promise<SpeechSynthesisResponse> {
			return unwrap(client.POST('/speech/tts', { body }));
		},
		async sendAssistantMessage(
			body: SendAssistantMessageRequest,
			onPartial?: (text: string) => void,
		): Promise<AssistantResponse> {
			if (!onPartial) return unwrap(client.POST('/assistant/messages', { body }));
			const response = await apiFetch(
				new Request(`${baseUrl}/assistant/messages`, {
					method: 'POST',
					credentials: 'include',
					headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
					body: JSON.stringify(body),
				}),
			);
			const streamed = response.headers.get('content-type')?.includes('text/event-stream');
			if (!response.ok || !streamed || !response.body) {
				return readResponse<AssistantResponse>(response);
			}
			return readAssistantStream(response.body, onPartial);
		},
		askAdvisoryQuestion(body: AskAdvisoryQuestionRequest): Promise<AskAdvisoryQuestionResponse> {
			return unwrap(client.POST('/advisory/questions', { body }));
		},
		submitAdvisoryFeedback(
			answerId: string,
			body: SubmitAdvisoryFeedbackRequest,
		): Promise<AdvisoryFeedback> {
			return unwrap(
				client.POST('/advisory/answers/{answerId}/feedback', {
					params: { path: { answerId } },
					body,
				}),
			);
		},
		listAdvisoryConversations(): Promise<AdvisoryConversation[]> {
			return unwrap(client.GET('/advisory/conversations'));
		},
		createAdvisoryConversation(): Promise<AdvisoryConversation> {
			return unwrap(client.POST('/advisory/conversations'));
		},
		getAdvisoryConversation(id: string): Promise<AdvisoryConversationDetail> {
			return unwrap(
				client.GET('/advisory/conversations/{id}', {
					params: { path: { id } },
				}),
			);
		},
		closeAdvisoryConversation(id: string): Promise<AdvisoryConversation> {
			return unwrap(
				client.POST('/advisory/conversations/{id}/close', {
					params: { path: { id } },
				}),
			);
		},
		async getMediaSignedUrl(mediaId: string): Promise<MediaSignedUrlResponse> {
			const request = new Request(
				`${baseUrl}/media-assets/${encodeURIComponent(mediaId)}/signed-url`,
				{ credentials: 'include' },
			);
			const response = await apiFetch(request);
			const signed = await readResponse<MediaSignedUrlResponse>(response);
			const origin = new URL(
				baseUrl,
				typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
			).origin;
			return { ...signed, url: new URL(signed.url, origin).toString() };
		},
		async uploadMediaAsset(
			file: Blob,
			filename = 'diagnosis-photo.jpg',
			purpose = 'DIAGNOSIS_PHOTO',
		): Promise<MediaAssetResponse> {
			const upload = await buildMultipartUpload(file, filename);
			const request = new Request(
				`${baseUrl}/media-assets?purpose=${encodeURIComponent(purpose)}`,
				{
					method: 'POST',
					headers: { 'content-type': upload.contentType },
					body: upload.body,
					credentials: 'include',
				},
			);
			const response = await apiFetch(request);
			return readResponse<MediaAssetResponse>(response);
		},
		createDiagnosisCase(body: CreateDiagnosisCaseRequest): Promise<DiagnosisCaseResponse> {
			return unwrap(client.POST('/diagnosis/cases', { body }));
		},
		listDiagnosisCases(): Promise<DiagnosisCaseResponse[]> {
			return unwrap(client.GET('/diagnosis/cases'));
		},
		getDiagnosisCase(caseId: string): Promise<DiagnosisCaseResponse> {
			return unwrap(client.GET('/diagnosis/cases/{id}', { params: { path: { id: caseId } } }));
		},
		selectDiagnosisCandidate(
			caseId: string,
			selectedCandidateId: string,
		): Promise<DiagnosisCaseResponse> {
			return unwrap(
				client.PATCH('/diagnosis/cases/{id}/selected-candidate', {
					params: { path: { id: caseId } },
					body: { selectedCandidateId },
				}),
			);
		},
		submitDiagnosisFeedback(
			caseId: string,
			body: DiagnosisFeedbackRequest,
		): Promise<DiagnosisFeedbackResponse> {
			return unwrap(
				client.POST('/diagnosis/cases/{id}/feedback', {
					params: { path: { id: caseId } },
					body,
				}),
			);
		},
		listApprovedProducts(): Promise<ApprovedProductApi[]> {
			return unwrap(client.GET('/knowledge/products'));
		},
		getFarmProfile(): Promise<FarmProfileResponse> {
			return unwrap(client.GET('/farm-records/profile'));
		},
		patchFarmProfile(body: PatchFarmProfileRequest): Promise<FarmProfileFarm> {
			return unwrap(client.PATCH('/farm-records/profile', { body }));
		},
		patchProductionUnit(unitId: string, body: PatchProductionUnitRequest): Promise<unknown> {
			return unwrap(
				client.PATCH('/farm-records/units/{id}', {
					params: { path: { id: unitId } },
					body,
				}),
			);
		},
		patchFarmSite(siteId: string, body: PatchFarmSiteRequest): Promise<unknown> {
			return unwrap(
				client.PATCH('/farm-records/sites/{id}', {
					params: { path: { id: siteId } },
					body,
				}),
			);
		},
		getCarePlans(): Promise<CarePlansResponse> {
			return unwrap(client.GET('/care/plans'));
		},
		getSafetyStatus(): Promise<SafetyStatusResponse> {
			return unwrap(client.GET('/safety/status'));
		},
		evaluateSafetyCheck(body: EvaluateSafetyCheckRequest): Promise<SafetyCheckResponse> {
			return unwrap(client.POST('/safety/checks', { body }));
		},
		getBillingMe(): Promise<BillingMeResponse> {
			return unwrap(client.GET('/billing/me'));
		},
		getBillingPlans(): Promise<BillingPlansResponse> {
			return unwrap(client.GET('/billing/plans'));
		},
		createBillingRequest(body: CreateBillingRequest): Promise<BillingRequestResult> {
			return unwrap(client.POST('/billing/requests', { body }));
		},
	};
}

export { ApiError };
