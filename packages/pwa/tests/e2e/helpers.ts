import { randomInt, randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Page, type Response } from '@playwright/test';

export const API_BASE_URL = process.env.E2E_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';
export const REFRESH_COOKIE_NAME = 'ng_refresh_token';
export const CSRF_COOKIE_NAME = 'ng_csrf_token';

export interface E2eAssistantAnswer {
	text: string;
	answerKind: string;
	conclusion?: string;
	quota?: {
		kind: string;
		used: number;
		limit: number | null;
		resetsOn: string | null;
	};
	citations: Array<{
		title: string;
		chunkId?: string;
		version: number;
		scope?: string;
		updatedAt?: string;
	}>;
}

export interface E2eAssistantBody {
	kind: string;
	conversationId?: string;
	captureSessionId?: string;
	messageId?: string;
	answerId?: string;
	blockedReason?: string;
	text?: string;
	answer?: E2eAssistantAnswer;
	clarification?: {
		question?: string;
		options?: Array<{ value: string; label: string }>;
	};
	[key: string]: unknown;
}

export interface RegisterResult {
	accessToken: string;
	tokenType: string;
	expiresIn: number;
	account: {
		accountId: string;
		loginIdentifier: string;
		role: string;
		status: string;
	};
	household: {
		householdId: string;
		displayName: string;
		provinceCode: string;
		communeCode: string;
		textScale: string;
		voiceEnabled: boolean;
		notifyWeather: boolean;
		notifyDiagnosis: boolean;
		notifyCapture: boolean;
	};
}

export function uniqueEmail(prefix = 'e2e'): string {
	return `${prefix}-${randomUUID()}@nomogreen.test`;
}

export function uniquePhone(): string {
	return `09${randomInt(10_000_000, 100_000_000)}`;
}

/** Match a backend API response by path/method regardless of localhost vs 127.0.0.1 host. */
export function isApiResponse(response: Response, path: string, method: string): boolean {
	return (
		new URL(response.url()).pathname === `/api/v1${path}` && response.request().method() === method
	);
}

export async function registerAccount(
	request: APIRequestContext,
	overrides: Partial<{
		loginIdentifier: string;
		password: string;
		displayName: string;
		provinceCode: string;
		communeCode: string;
	}> = {},
): Promise<RegisterResult> {
	const payload = {
		loginIdentifier: uniqueEmail(),
		password: 'MatKhau123',
		displayName: 'Nguyễn Thị Lan',
		provinceCode: '01',
		communeCode: '00004',
		...overrides,
	};
	const response = await request.post(`${API_BASE_URL}/auth/register`, { data: payload });
	if (!response.ok()) {
		throw new Error(`register failed (${response.status()}): ${await response.text()}`);
	}
	return (await response.json()) as RegisterResult;
}

export async function expectVoiceAssistant(page: Page): Promise<void> {
	await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
	await expect(page.getByRole('button', { name: 'Bắt đầu nói' }).first()).toBeVisible();
}

/** Open the unified assistant at /voice (listening stage unless q auto-sends). */
export async function openVoiceAssistant(page: Page, question?: string): Promise<void> {
	await page.goto(question ? `/voice?q=${encodeURIComponent(question)}` : '/voice');
	await expect(page).toHaveTitle('NomoGreen AI - Trợ lý AI');
}

/** The final assistant response, whether it came whole or as an event stream. */
export async function assistantBody<T>(response: Response): Promise<T> {
	const text = await response.text();
	if (!response.headers()['content-type']?.includes('text/event-stream')) {
		return JSON.parse(text) as T;
	}
	const last = text.trim().split('\n\n').at(-1) ?? '';
	const event = JSON.parse(last.replace(/^data: /, '')) as { type: string; response?: T };
	if (event.type !== 'done') throw new Error(`Assistant stream ended with ${last}`);
	return event.response as T;
}

/** Send a text message from either the listening or answer stage of /voice. */
export async function sendAssistantMessage(
	page: Page,
	text: string,
): Promise<{ response: Response; body: E2eAssistantBody }> {
	const followUp = page.getByRole('textbox', { name: 'Hỏi thêm' });
	const composer = page.getByRole('textbox', { name: 'Câu hỏi cho trợ lý AI' });
	if (await followUp.isVisible()) {
		await followUp.fill(text);
	} else {
		if (!(await composer.isVisible())) {
			await page.getByRole('button', { name: 'Gõ câu hỏi' }).click();
		}
		await expect(composer).toBeVisible();
		await composer.fill(text);
	}
	const responsePromise = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === '/api/v1/assistant/messages' &&
			response.request().method() === 'POST',
	);
	await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).first().click();
	const response = await responsePromise;
	return { response, body: await assistantBody<E2eAssistantBody>(response) };
}

/** Photo diagnosis lives inside /voice; the footer scan button appears in answer stage. */
export async function openAssistantPhotoSheet(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'Chụp ảnh chẩn đoán' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('heading', { name: 'Chẩn đoán ảnh' })).toBeVisible();
}

export async function loginAccount(
	request: APIRequestContext,
	loginIdentifier: string,
	password = 'MatKhau123',
): Promise<RegisterResult> {
	const response = await request.post(`${API_BASE_URL}/auth/login`, {
		data: { loginIdentifier, password },
	});
	if (!response.ok()) {
		throw new Error(`login failed (${response.status()}): ${await response.text()}`);
	}
	return (await response.json()) as RegisterResult;
}

export interface AdminLoginResult {
	accessToken: string;
	tokenType?: string;
	expiresIn?: number;
	csrfToken?: string;
	admin: {
		id: string;
		email: string;
		displayName: string;
		role: 'ADMIN' | 'EDITOR';
	};
}

const adminTokenCache = new Map<string, { result: AdminLoginResult; expiresAt: number }>();

/** Per-process loopback address so parallel E2E workers do not share one rate-limit bucket. */
function e2eAdminIp(role: 'ADMIN' | 'EDITOR'): string {
	return `198.51.${process.pid % 250}.${role === 'ADMIN' ? 10 : 11}`;
}

/** Sign in through the dedicated AdminUser endpoint (not the household auth API). */
export async function loginAdmin(
	request: APIRequestContext,
	role: 'ADMIN' | 'EDITOR' = 'ADMIN',
	overrides: { email?: string; password?: string } = {},
): Promise<AdminLoginResult> {
	const email =
		overrides.email ??
		(role === 'ADMIN'
			? (process.env.E2E_ADMIN_IDENTIFIER ?? 'admin@nomogreen.local')
			: (process.env.E2E_EDITOR_IDENTIFIER ?? 'editor@nomogreen.local'));
	const password =
		overrides.password ??
		(role === 'ADMIN'
			? (process.env.E2E_ADMIN_PASSWORD ?? 'NomoGreen@123')
			: (process.env.E2E_EDITOR_PASSWORD ?? 'NomoGreen@123'));
	const cacheKey = `${role}:${email}:${password}`;
	const cached = adminTokenCache.get(cacheKey);
	if (cached && cached.expiresAt > Date.now() + 60_000) return cached.result;
	const response = await request.post(`${API_BASE_URL}/admin/auth/login`, {
		headers: { 'cf-connecting-ip': e2eAdminIp(role) },
		data: { email, password },
	});
	if (!response.ok()) {
		throw new Error(`admin login failed (${response.status()}): ${await response.text()}`);
	}
	const result = (await response.json()) as AdminLoginResult;
	adminTokenCache.set(cacheKey, {
		result,
		expiresAt: Date.now() + Math.max(60, (result.expiresIn ?? 900) - 60) * 1000,
	});
	return result;
}

export interface SeedWeatherInput {
	provinceCode: string;
	communeCode: string;
	source: string;
	current: {
		temperature_2m: number;
		relative_humidity_2m: number;
		precipitation: number;
		wind_speed_10m: number;
	};
	alerts?: Array<{
		type: string;
		severity: string;
		title: string;
		message: string;
	}>;
	validMinutes?: number;
}

/** Ingest a deterministic weather snapshot + optional alerts through the real API. */
export async function ingestWeather(
	request: APIRequestContext,
	input: SeedWeatherInput,
): Promise<void> {
	const editor = await loginAdmin(request, 'EDITOR');
	const now = new Date();
	const validMinutes = input.validMinutes ?? 10;
	const validFrom = new Date(now.getTime() - 60_000).toISOString();
	const validUntil = new Date(now.getTime() + validMinutes * 60_000).toISOString();
	const alertValidTo = new Date(now.getTime() + Math.max(validMinutes, 60) * 60_000).toISOString();
	const response = await request.post(`${API_BASE_URL}/weather/ingest`, {
		headers: { authorization: `Bearer ${editor.accessToken}` },
		data: {
			provinceCode: input.provinceCode,
			communeCode: input.communeCode,
			observedAt: now.toISOString(),
			validFrom,
			validUntil,
			current: input.current,
			hourly: [],
			daily: [],
			source: input.source,
			alerts: (input.alerts ?? []).map((alert, index) => ({
				provinceCodes: [input.provinceCode],
				communeCodes: [input.communeCode],
				type: alert.type,
				severity: alert.severity,
				title: alert.title,
				message: alert.message,
				validFrom,
				validTo: alertValidTo,
				source: input.source,
				externalAlertId: `${input.source}-${randomUUID()}-${index}`,
			})),
		},
	});
	if (![200, 201].includes(response.status())) {
		throw new Error(`weather ingest failed (${response.status()}): ${await response.text()}`);
	}
}
