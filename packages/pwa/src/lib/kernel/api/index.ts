import { API_BASE_URL } from '$app/env/public';
import { createApiClient } from './client';

/** Shared API client wired to the runtime backend URL. */
export const api = createApiClient({ baseUrl: API_BASE_URL });

export { type ApiClient, createApiClient, toHouseholdProfile } from './client';
export { CSRF_COOKIE_NAME, getCsrfToken } from './csrf';
export { ApiError, apiErrorMessage, toApiError } from './errors';
export { clearAccessToken, getAccessToken, setAccessToken } from './token-store';
export type {
	AccountRole,
	AccountStatus,
	AdvisoryAnswerKind,
	AdvisoryCitation,
	AdvisoryConversation,
	AdvisoryConversationDetail,
	AdvisoryConversationMessage,
	AdvisoryFeedback,
	AdvisoryFeedbackRating,
	AskAdvisoryQuestionRequest,
	AskAdvisoryQuestionResponse,
	AuthResponse,
	AuthSession,
	AuthTokens,
	CaptureChoiceOption,
	CaptureCommitResponse,
	CaptureDraft,
	CaptureFieldProvenance,
	CaptureFieldSource,
	CaptureFieldStatus,
	CaptureSessionResponse,
	CaptureTurn,
	ConfirmCaptureRequest,
	CorrectCaptureFieldRequest,
	CreateCaptureSessionRequest,
	CreatedCaptureRef,
	HouseholdProfile,
	HouseholdRecord,
	HouseholdResponse,
	LoginRequest,
	MeResponse,
	NewsArticleDetail,
	NewsArticleSummary,
	NewsBodyBlock,
	NewsSource,
	NotificationApiItem,
	NotificationRecord,
	NotificationsResponse,
	RegisterRequest,
	SafeAccount,
	SpeechSynthesisRequest,
	SpeechSynthesisResponse,
	SpeechTranscriptionResponse,
	SubmitAdvisoryFeedbackRequest,
	SubmitCaptureTurnRequest,
	UpdatePreferencesRequest,
	WeatherAlert,
	WeatherCurrentResponse,
	WeatherLocation,
	WeatherSnapshot,
} from './types';
