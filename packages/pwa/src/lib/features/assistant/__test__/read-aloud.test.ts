import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ApiClient } from '#lib/kernel/api/client';
import { createReadAloud, resolveSpeechAudioUrl } from '../read-aloud.svelte';

interface FakeAudioInstance {
	src: string;
	onended: (() => void) | null;
	onerror: (() => void) | null;
	play: Mock;
	pause: Mock;
}

let audioInstances: FakeAudioInstance[] = [];
let playImpl: () => Promise<void> = async () => {};
let pauseSpy: Mock;

class FakeAudio implements FakeAudioInstance {
	src: string;
	onended: (() => void) | null = null;
	onerror: (() => void) | null = null;
	play: Mock;
	pause: Mock;

	constructor(src: string) {
		this.src = src;
		this.play = vi.fn(() => playImpl());
		this.pause = pauseSpy;
		audioInstances.push(this);
	}
}

function speechResponse(url = '/api/v1/media-assets/media-1/content?expires=1&token=t') {
	return {
		audio: {
			mediaId: 'media-1',
			mime: 'audio/wav',
			sizeBytes: 100,
			ttlAt: null,
			url,
			urlExpiresAt: '2026-12-17T12:00:00.000Z',
		},
		cached: false,
		meta: {},
	};
}

function fakeClient(synthesizeSpeech = vi.fn()): ApiClient {
	return { synthesizeSpeech } as unknown as ApiClient;
}

describe('read aloud controller', () => {
	beforeEach(() => {
		audioInstances = [];
		playImpl = async () => {};
		pauseSpy = vi.fn();
		vi.stubGlobal('Audio', FakeAudio);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('resolves relative signed media URLs against the API origin', () => {
		expect(
			resolveSpeechAudioUrl('/api/v1/media-assets/m/content?token=t', 'http://api.test/api/v1'),
		).toBe('http://api.test/api/v1/media-assets/m/content?token=t');
		expect(resolveSpeechAudioUrl('https://cdn.test/a.wav', 'http://api.test/api/v1')).toBe(
			'https://cdn.test/a.wav',
		);
	});

	it('synthesizes, plays, and toggles stop for the active answer', async () => {
		const synthesizeSpeech = vi.fn().mockResolvedValue(speechResponse());
		const reader = createReadAloud(() => fakeClient(synthesizeSpeech));

		const first = reader.toggle('ans-1', '  Xin chào  ');
		expect(reader.speaking('ans-1')).toBe(true);
		expect(reader.status).toBe('loading');
		await first;

		expect(synthesizeSpeech).toHaveBeenCalledWith({ text: 'Xin chào' });
		expect(reader.status).toBe('playing');
		expect(reader.speaking('ans-1')).toBe(true);
		expect(audioInstances).toHaveLength(1);
		expect(audioInstances[0]?.src).toContain('/api/v1/media-assets/media-1/content');
		expect(audioInstances[0]?.play).toHaveBeenCalledOnce();

		await reader.toggle('ans-1', 'Xin chào');
		expect(pauseSpy).toHaveBeenCalledOnce();
		expect(reader.status).toBe('idle');
		expect(reader.speaking('ans-1')).toBe(false);

		await reader.toggle('ans-1', 'Xin chào');
		audioInstances[1]?.onended?.();
		expect(reader.status).toBe('idle');
		expect(reader.activeId).toBeNull();
	});

	it('ignores a stale synthesis response after stop or a newer answer', async () => {
		const firstResponse = Promise.withResolvers<unknown>();
		const synthesizeSpeech = vi
			.fn()
			.mockImplementationOnce(() => firstResponse.promise)
			.mockResolvedValueOnce(speechResponse('/api/v1/media-assets/media-2/content?token=t'));
		const reader = createReadAloud(() => fakeClient(synthesizeSpeech));

		const first = reader.toggle('ans-1', 'Câu một');
		await reader.toggle('ans-2', 'Câu hai');
		expect(reader.activeId).toBe('ans-2');
		expect(audioInstances).toHaveLength(1);

		firstResponse.resolve(speechResponse());
		await first;
		expect(reader.activeId).toBe('ans-2');
		expect(reader.status).toBe('playing');
		expect(audioInstances).toHaveLength(1);
		expect(audioInstances[0]?.src).toContain('/media-2/');
	});

	it('surfaces synthesis and playback failures and clears them on stop', async () => {
		const synthesizeSpeech = vi
			.fn()
			.mockRejectedValueOnce(new Error('Dịch vụ TTS lỗi'))
			.mockResolvedValue(speechResponse());
		const reader = createReadAloud(() => fakeClient(synthesizeSpeech));

		await reader.toggle('ans-1', 'Câu hỏi');
		expect(reader.status).toBe('idle');
		expect(reader.error).toBe('Dịch vụ TTS lỗi');

		playImpl = async () => {
			throw new Error('NotAllowedError');
		};
		await reader.toggle('ans-1', 'Câu hỏi');
		expect(reader.status).toBe('idle');
		expect(reader.error).toMatch(/Chưa phát được âm thanh/);

		playImpl = async () => {};
		await reader.toggle('ans-1', 'Câu hỏi');
		expect(reader.error).toBe('');
		audioInstances.at(-1)?.onerror?.();
		expect(reader.status).toBe('idle');
		expect(reader.error).toMatch(/Chưa phát được âm thanh/);

		reader.stop();
		expect(reader.error).toBe('');
		expect(reader.activeId).toBeNull();
	});
});
