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

describe('API client speech upload', () => {
	beforeEach(() => {
		clearAccessToken();
	});

	it('uploads recorded audio as multipart with bearer auth and returns transcript', async () => {
		setAccessToken('access-1');
		const requests: Request[] = [];
		const fetchImpl = vi.fn(async (request: Request) => {
			requests.push(request);
			return jsonResponse({ transcript: 'Hôm nay trồng cải ngọt', confidence: 0.3 });
		});
		const client = createApiClient({ baseUrl: BASE_URL, fetchImpl });

		const audio = new Blob(['audio'], { type: 'audio/webm' });
		await expect(client.transcribeAudio(audio, 'voice.webm')).resolves.toEqual({
			transcript: 'Hôm nay trồng cải ngọt',
			confidence: 0.3,
		});

		expect(requests).toHaveLength(1);
		const request = requests[0];
		if (!request) throw new Error('Expected request');
		expect(request.method).toBe('POST');
		expect(request.url).toBe(`${BASE_URL}/speech/asr/upload`);
		expect(request.headers.get('authorization')).toBe('Bearer access-1');
		expect(request.credentials).toBe('include');
	});
});
