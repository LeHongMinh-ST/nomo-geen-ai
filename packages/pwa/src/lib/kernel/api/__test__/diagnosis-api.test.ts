// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../client';
import { clearAccessToken, setAccessToken } from '../token-store';
import type { DiagnosisCaseResponse, MediaAssetResponse } from '../types';

const BASE_URL = 'http://api.test/api/v1';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

const mediaAsset: MediaAssetResponse = {
	mediaId: 'media-1',
	purpose: 'DIAGNOSIS_PHOTO',
	mime: 'image/jpeg',
	sizeBytes: 42_000,
	checksum: 'a'.repeat(64),
	originalName: 'leaf.jpg',
	status: 'READY',
	ttlAt: null,
	createdAt: '2026-12-17T03:00:00.000Z',
};

const diagnosisCase: DiagnosisCaseResponse = {
	caseId: 'case-1',
	status: 'ANALYZING',
	subjectDomain: 'CROP',
	unitId: null,
	siteId: null,
	speciesId: null,
	originConversationId: null,
	selectedCandidateId: null,
	mediaIds: ['media-1'],
	quality: { score: 0.85, acceptable: true, flags: [] },
	candidates: [],
	disclaimer: 'Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.',
	disclaimerVersion: null,
	modelVersion: null,
	kbVersion: null,
	policyVersion: null,
	errorCode: null,
	createdAt: '2026-12-17T03:00:00.000Z',
	completedAt: null,
};

describe('API client diagnosis endpoints', () => {
	beforeEach(() => {
		clearAccessToken();
	});

	it('uploads multipart media, creates/lists/gets cases and posts feedback against real paths', async () => {
		setAccessToken('access-1');
		const seen: Array<{ method: string; path: string; body?: unknown }> = [];
		const fetchImpl = vi.fn(async (request: Request) => {
			const url = new URL(request.url);
			if (request.method === 'POST' && url.pathname === '/api/v1/media-assets') {
				seen.push({ method: request.method, path: `${url.pathname}${url.search}` });
				const form = await request.formData();
				const file = form.get('file');
				expect(file).toBeInstanceOf(File);
				expect((file as File).name).toBe('leaf.jpg');
				return jsonResponse(mediaAsset, 201);
			}
			if (request.method === 'POST' && url.pathname === '/api/v1/advisory/conversations') {
				seen.push({ method: request.method, path: url.pathname });
				return jsonResponse(
					{
						id: 'conv-1',
						householdId: 'hh-1',
						context: {},
						status: 'ACTIVE',
						createdAt: '2026-12-17T03:00:00.000Z',
						updatedAt: '2026-12-17T03:00:00.000Z',
					},
					201,
				);
			}
			if (request.method === 'POST' && url.pathname === '/api/v1/diagnosis/cases') {
				const body = await request.json();
				seen.push({ method: request.method, path: url.pathname, body });
				return jsonResponse(diagnosisCase, 201);
			}
			if (request.method === 'GET' && url.pathname === '/api/v1/diagnosis/cases') {
				seen.push({ method: request.method, path: url.pathname });
				return jsonResponse([diagnosisCase]);
			}
			if (request.method === 'GET' && url.pathname === '/api/v1/diagnosis/cases/case-1') {
				seen.push({ method: request.method, path: url.pathname });
				return jsonResponse({ ...diagnosisCase, status: 'COMPLETED' });
			}
			if (
				request.method === 'PATCH' &&
				url.pathname === '/api/v1/diagnosis/cases/case-1/selected-candidate'
			) {
				const body = await request.json();
				seen.push({ method: request.method, path: url.pathname, body });
				return jsonResponse({ ...diagnosisCase, selectedCandidateId: 'cand-2' });
			}
			if (request.method === 'POST' && url.pathname === '/api/v1/diagnosis/cases/case-1/feedback') {
				const body = await request.json();
				seen.push({ method: request.method, path: url.pathname, body });
				return jsonResponse(
					{
						id: 'feedback-1',
						caseId: 'case-1',
						householdId: 'hh-1',
						rating: 'HELPFUL',
						actualResult: 'Sâu tơ',
						note: null,
						createdAt: '2026-12-17T03:05:00.000Z',
					},
					201,
				);
			}
			return jsonResponse({ statusCode: 404, code: 'NOT_FOUND', message: 'not found' }, 404);
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		await client.uploadMediaAsset(
			new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
			'leaf.jpg',
			'DIAGNOSIS_PHOTO',
		);
		await client.createDiagnosisCase({
			mediaIds: ['media-1'],
			unitId: 'unit-1',
			originConversationId: 'conv-1',
			idempotencyKey: 'key-1',
		});
		await client.createAdvisoryConversation();
		await client.listDiagnosisCases();
		await client.getDiagnosisCase('case-1');
		await client.selectDiagnosisCandidate('case-1', 'cand-2');
		await client.submitDiagnosisFeedback('case-1', {
			rating: 'HELPFUL',
			actualResult: 'Sâu tơ',
		});

		expect(seen).toEqual([
			{ method: 'POST', path: '/api/v1/media-assets?purpose=DIAGNOSIS_PHOTO' },
			{
				method: 'POST',
				path: '/api/v1/diagnosis/cases',
				body: {
					mediaIds: ['media-1'],
					unitId: 'unit-1',
					originConversationId: 'conv-1',
					idempotencyKey: 'key-1',
				},
			},
			{ method: 'POST', path: '/api/v1/advisory/conversations' },
			{ method: 'GET', path: '/api/v1/diagnosis/cases' },
			{ method: 'GET', path: '/api/v1/diagnosis/cases/case-1' },
			{
				method: 'PATCH',
				path: '/api/v1/diagnosis/cases/case-1/selected-candidate',
				body: { selectedCandidateId: 'cand-2' },
			},
			{
				method: 'POST',
				path: '/api/v1/diagnosis/cases/case-1/feedback',
				body: { rating: 'HELPFUL', actualResult: 'Sâu tơ' },
			},
		]);
		const firstRequest = fetchImpl.mock.calls[0]?.[0];
		expect(firstRequest?.headers.get('authorization')).toBe('Bearer access-1');
		expect(firstRequest?.credentials).toBe('include');
	});

	it('builds an explicit in-memory multipart body with its boundary header', async () => {
		class TrackedFile extends File {
			reads = 0;
			override async arrayBuffer(): Promise<ArrayBuffer> {
				this.reads += 1;
				return super.arrayBuffer();
			}
		}
		setAccessToken('access-1');
		const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
		const file = new TrackedFile([bytes], 'photo "1".jpg', { type: 'image/jpeg' });
		const fetchImpl = vi.fn(async (request: Request) => {
			const contentType = request.headers.get('content-type') ?? '';
			expect(contentType).toMatch(/^multipart\/form-data; boundary=----NomoGreen[0-9a-f]+$/);
			const raw = await request.clone().text();
			expect(raw).toContain(
				'Content-Disposition: form-data; name="file"; filename="photo _1_.jpg"',
			);
			expect(raw).toContain('Content-Type: image/jpeg');
			const form = await request.formData();
			const uploaded = form.get('file');
			expect(uploaded).toBeInstanceOf(File);
			expect((uploaded as File).name).toBe('photo _1_.jpg');
			expect(Array.from(new Uint8Array(await (uploaded as File).arrayBuffer()))).toEqual(
				Array.from(bytes),
			);
			return jsonResponse(mediaAsset, 201);
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		await client.uploadMediaAsset(file, 'photo "1".jpg', 'DIAGNOSIS_PHOTO');

		expect(file.reads).toBe(1);
	});

	it('resolves a signed URL for the exact uploaded diagnosis media', async () => {
		setAccessToken('access-1');
		const fetchImpl = vi.fn(async (_request: Request) =>
			jsonResponse({
				mediaId: 'media-1',
				url: '/api/v1/media-assets/media-1/content?expires=9999999999999&token=signed',
				expiresAt: '2030-01-01T00:00:00.000Z',
			}),
		);
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		const signed = await client.getMediaSignedUrl('media-1');

		expect(signed).toEqual({
			mediaId: 'media-1',
			url: `${new URL(BASE_URL).origin}/api/v1/media-assets/media-1/content?expires=9999999999999&token=signed`,
			expiresAt: '2030-01-01T00:00:00.000Z',
		});
		const request = fetchImpl.mock.calls[0]?.[0];
		expect(new URL(request?.url ?? '').pathname).toBe('/api/v1/media-assets/media-1/signed-url');
		expect(request?.headers.get('authorization')).toBe('Bearer access-1');
		expect(request?.credentials).toBe('include');
	});

	it('maps diagnosis backend errors to UI messages', async () => {
		const fetchImpl = vi.fn(async () =>
			jsonResponse(
				{
					statusCode: 404,
					code: 'DIAGNOSIS_CASE_NOT_FOUND',
					message: 'Không tìm thấy ca chẩn đoán.',
				},
				404,
			),
		);
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		await expect(client.getDiagnosisCase('missing')).rejects.toMatchObject({
			code: 'DIAGNOSIS_CASE_NOT_FOUND',
			status: 404,
			message: 'Không tìm thấy ca chẩn đoán.',
		});
	});
});
