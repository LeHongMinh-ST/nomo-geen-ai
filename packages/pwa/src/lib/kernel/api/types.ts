/**
 * OpenAPI contract types for the PWA endpoints it consumes.
 * Mirrors packages/server controllers + DTOs (prefix /api/v1).
 * Auth contract: access token in JSON; refresh token in HttpOnly cookie + X-CSRF-Token header.
 */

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

export interface UpdatePreferencesRequest {
	textScale?: 'normal' | 'large';
	voiceEnabled?: boolean;
	notifyWeather?: boolean;
	notifyDiagnosis?: boolean;
	notifyCapture?: boolean;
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
}
