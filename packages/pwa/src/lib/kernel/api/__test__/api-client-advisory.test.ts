// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../client';
import { clearAccessToken, setAccessToken } from '../token-store';

const BASE_URL = 'http://api.test/api/v1';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

describe('API client advisory + speech', () => {
	beforeEach(() => {
		clearAccessToken();
		setAccessToken('access-1');
	});

	it('posts questions, feedback, conversation reads and close with bearer auth', async () => {
		const requests: Request[] = [];
		const fetchImpl = vi.fn(async (request: Request) => {
			requests.push(request);
			const path = new URL(request.url).pathname;
			if (path.endsWith('/advisory/questions')) {
				return jsonResponse(
					{
						conversationId: 'conv-1',
						answerId: 'ans-1',
						answer: {
							text: 'Trả lời',
							answerKind: 'GROUNDED',
							citations: [],
							modelVersion: 'm',
							promptVersion: 'p',
							kbVersion: 'kb',
						},
					},
					201,
				);
			}
			if (path.endsWith('/feedback')) {
				return jsonResponse({ id: 'fb-1', answerId: 'ans-1', rating: 'USEFUL' }, 201);
			}
			if (path.endsWith('/advisory/conversations')) {
				return jsonResponse([{ id: 'conv-1', status: 'ACTIVE' }]);
			}
			if (path.endsWith('/close')) {
				return jsonResponse({ id: 'conv-1', status: 'CLOSED' });
			}
			return jsonResponse({
				conversation: { id: 'conv-1', status: 'ACTIVE' },
				messages: [{ id: 'msg-1', role: 'USER', content: 'Hỏi' }],
			});
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		const asked = await client.askAdvisoryQuestion({
			question: 'Sâu tơ trên cải ngọt?',
			screen: 'voice',
		});
		expect(asked.answer.answerKind).toBe('GROUNDED');

		await client.submitAdvisoryFeedback('ans-1', { rating: 'USEFUL' });
		await expect(client.listAdvisoryConversations()).resolves.toHaveLength(1);
		const detail = await client.getAdvisoryConversation('conv-1');
		expect(detail.messages[0]).toMatchObject({ role: 'USER', content: 'Hỏi' });
		const closed = await client.closeAdvisoryConversation('conv-1');
		expect(closed.status).toBe('CLOSED');

		expect(requests.map((request) => `${request.method} ${new URL(request.url).pathname}`)).toEqual(
			[
				'POST /api/v1/advisory/questions',
				'POST /api/v1/advisory/answers/ans-1/feedback',
				'GET /api/v1/advisory/conversations',
				'GET /api/v1/advisory/conversations/conv-1',
				'POST /api/v1/advisory/conversations/conv-1/close',
			],
		);
		for (const request of requests) {
			expect(request.headers.get('authorization')).toBe('Bearer access-1');
		}
		expect(await requests[0]?.json()).toEqual({
			question: 'Sâu tơ trên cải ngọt?',
			screen: 'voice',
		});
		expect(await requests[1]?.json()).toEqual({ rating: 'USEFUL' });
	});

	it('posts TTS synthesis requests and returns the audio asset', async () => {
		const requests: Request[] = [];
		const fetchImpl = vi.fn(async (request: Request) => {
			requests.push(request);
			return jsonResponse(
				{
					audio: {
						mediaId: 'media-1',
						mime: 'audio/wav',
						sizeBytes: 100,
						ttlAt: null,
						url: '/api/v1/media-assets/media-1/content?expires=1&token=t',
						urlExpiresAt: '2026-12-17T11:00:00.000Z',
					},
					cached: false,
					meta: { modelVersion: 'local-tts-v1' },
				},
				200,
			);
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		const result = await client.synthesizeSpeech({ text: 'Xin chào' });

		expect(result.audio.url).toContain('/media-assets/');
		expect(requests).toHaveLength(1);
		expect(requests[0]?.method).toBe('POST');
		expect(new URL(requests[0]?.url ?? '').pathname).toBe('/api/v1/speech/tts');
		expect(await requests[0]?.json()).toEqual({ text: 'Xin chào' });
	});
});
