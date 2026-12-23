import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/kernel/api/client';
import {
	createReadAloud,
	resolveSpeechAudioUrl,
	selectVietnameseVoice,
	speechChunks,
} from '../read-aloud.svelte';

/** Trình phát dùng chung; `plays` ghi lại từng đoạn đã phát. */
const player = {
	src: '',
	onended: null as (() => void) | null,
	onerror: null as (() => void) | null,
	play: vi.fn(() => {
		plays.push(player.src);
		return playImpl();
	}),
	pause: vi.fn(),
};
const plays: string[] = [];
let playImpl: () => Promise<void> = async () => {};

vi.mock('#lib/kernel/audio/speech-player', async (original) => ({
	...(await original<typeof import('#lib/kernel/audio/speech-player')>()),
	speechPlayer: () => player,
}));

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
		plays.length = 0;
		playImpl = async () => {};
		player.onended = null;
		player.onerror = null;
		player.pause.mockClear();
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

	it('selects a Vietnamese browser voice matching the chosen region', () => {
		const voices = [
			{ name: 'Linh', lang: 'vi-VN', voiceURI: 'vi-linh' },
			{ name: 'Giọng Sài Gòn', lang: 'vi-VN', voiceURI: 'vi-south' },
			{ name: 'Giọng Hà Nội', lang: 'vi-VN', voiceURI: 'vi-north' },
		];
		expect(selectVietnameseVoice(voices, 'bac')?.name).toBe('Giọng Hà Nội');
		expect(selectVietnameseVoice(voices, 'nam')?.name).toBe('Giọng Sài Gòn');
		expect(selectVietnameseVoice(voices, 'trung')?.name).toBe('Linh');
		expect(
			selectVietnameseVoice([{ name: 'English', lang: 'en-US', voiceURI: 'en' }], 'bac'),
		).toBeUndefined();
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
		expect(plays).toHaveLength(1);
		expect(plays[0]).toContain('/api/v1/media-assets/media-1/content');

		await reader.toggle('ans-1', 'Xin chào');
		expect(player.pause).toHaveBeenCalledOnce();
		expect(reader.status).toBe('idle');
		expect(reader.speaking('ans-1')).toBe(false);

		await reader.toggle('ans-1', 'Xin chào');
		player.onended?.();
		expect(reader.status).toBe('idle');
		expect(reader.activeId).toBeNull();
	});

	it('đọc bài dài theo đoạn: phát câu đầu ngay, tải sẵn đoạn kế rồi tự nối tiếp', async () => {
		const first = 'Câu đầu cần 1.5 lít.';
		const long = `${first} ${'Câu sau khá dài để vượt ngưỡng tách đoạn. '.repeat(8)}`.trim();
		const chunks = speechChunks(long);
		expect(chunks[0]).toBe(first);
		expect(chunks.join(' ')).toBe(long);
		const synthesizeSpeech = vi.fn().mockResolvedValue(speechResponse());
		const readAloud = createReadAloud(() => fakeClient(synthesizeSpeech));

		await readAloud.say('a', long);
		expect(plays).toHaveLength(1);
		expect(synthesizeSpeech.mock.calls.map(([body]) => body.text)).toEqual(chunks.slice(0, 2));

		for (let index = 1; index < chunks.length; index += 1) {
			player.onended?.();
			await vi.waitFor(() => expect(plays).toHaveLength(index + 1));
			expect(readAloud.speaking('a')).toBe(true);
		}
		player.onended?.();
		expect(readAloud.status).toBe('idle');

		await readAloud.say('b', long);
		const count = plays.length;
		readAloud.stop();
		player.onended?.();
		await Promise.resolve();
		expect(plays).toHaveLength(count);
	});

	it('ignores a stale synthesis response after stop or a newer answer', async () => {
		const firstResponse = Promise.withResolvers<unknown>();
		const synthesizeSpeech = vi
			.fn()
			.mockImplementationOnce(() => firstResponse.promise)
			.mockResolvedValueOnce(speechResponse('/api/v1/media-assets/media-2/content?token=t'));
		const reader = createReadAloud(() => fakeClient(synthesizeSpeech));

		const first = reader.toggle('ans-1', 'Câu một');
		await vi.waitFor(() => expect(synthesizeSpeech).toHaveBeenCalledOnce());
		await reader.toggle('ans-2', 'Câu hai');
		expect(reader.activeId).toBe('ans-2');
		expect(plays).toHaveLength(1);

		firstResponse.resolve(speechResponse());
		await first;
		expect(reader.activeId).toBe('ans-2');
		expect(reader.status).toBe('playing');
		expect(plays).toHaveLength(1);
		expect(plays[0]).toContain('/media-2/');
	});

	it('uses Vietnamese browser speech when server TTS is the local stub', async () => {
		const spoken: string[] = [];
		class FakeUtterance {
			text: string;
			lang = '';
			rate = 1;
			voice: unknown = null;
			onend: (() => void) | null = null;
			onerror: (() => void) | null = null;
			constructor(text: string) {
				this.text = text;
			}
		}
		vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
		vi.stubGlobal('speechSynthesis', {
			cancel() {},
			getVoices() {
				return [];
			},
			speak(utterance: FakeUtterance) {
				spoken.push(utterance.text);
				queueMicrotask(() => utterance.onend?.());
			},
		});
		const synthesizeSpeech = vi.fn();
		const client = {
			synthesizeSpeech,
			getTtsStatus: vi.fn().mockResolvedValue({ localFallback: true }),
		} as unknown as ApiClient;
		const reader = createReadAloud(() => client);

		await reader.say('greeting', 'Xin chào');
		expect(spoken).toEqual(['Xin chào']);
		expect(synthesizeSpeech).not.toHaveBeenCalled();

		reader.stop();
		expect(reader.status).toBe('idle');
	});

	it('surfaces synthesis and playback failures and clears them on stop', async () => {
		const synthesizeSpeech = vi
			.fn()
			.mockRejectedValueOnce(new Error('Dịch vụ TTS lỗi'))
			.mockRejectedValueOnce(new Error('Dịch vụ TTS lỗi'))
			.mockResolvedValue(speechResponse());
		const reader = createReadAloud(() => fakeClient(synthesizeSpeech));

		await reader.toggle('ans-1', 'Câu hỏi');
		expect(synthesizeSpeech).toHaveBeenCalledTimes(2);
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
		player.onerror?.();
		expect(reader.status).toBe('idle');
		expect(reader.error).toMatch(/Chưa phát được âm thanh/);

		reader.stop();
		expect(reader.error).toBe('');
		expect(reader.activeId).toBeNull();
	});

	it('máy đọc lỗi thoáng qua thì thử lại, không im cả bài', async () => {
		const synthesizeSpeech = vi
			.fn()
			.mockRejectedValueOnce(new Error('TTS bận'))
			.mockResolvedValue(speechResponse());
		const reader = createReadAloud(() => fakeClient(synthesizeSpeech));
		await reader.say('a', 'Câu một.');
		expect(plays).toHaveLength(1);
		expect(reader.error).toBe('');
	});

	it('bị chặn tự phát thì chỉ người dùng cách nghe', async () => {
		playImpl = async () => {
			throw new DOMException('blocked', 'NotAllowedError');
		};
		const reader = createReadAloud(() => fakeClient(vi.fn().mockResolvedValue(speechResponse())));
		await reader.say('a', 'Câu một.');
		expect(reader.error).toMatch(/chạm “Nghe lại”/);
	});

	it('đoạn mở đầu luôn ngắn, câu dài thì ngắt ở dấu phẩy, không mất chữ', () => {
		const long =
			'Lúa bị đạo ôn thì bạn nên kiểm tra ruộng vào sáng sớm, ngắt bỏ lá bệnh nặng, thu gom tàn dư và giữ ruộng thông thoáng để bệnh không lây sang ruộng bên cạnh. Bón 1,5 kg mỗi sào.';
		const chunks = speechChunks(long);
		expect(chunks[0]).toBe(
			'Lúa bị đạo ôn thì bạn nên kiểm tra ruộng vào sáng sớm, ngắt bỏ lá bệnh nặng,',
		);
		expect(chunks.join(' ')).toBe(long);
	});

	describe('đọc bài còn đang được viết', () => {
		const setup = () => {
			const synthesizeSpeech = vi.fn().mockResolvedValue(speechResponse());
			const reader = createReadAloud(() => fakeClient(synthesizeSpeech));
			const said = () => synthesizeSpeech.mock.calls.map(([body]) => body.text);
			return { reader, said };
		};
		const endClip = () => player.onended?.();

		it('đọc ngay câu đầu, có thêm chữ thì đọc tiếp, không lặp lại', async () => {
			const { reader, said } = setup();
			await reader.follow('a', 'Câu một.');
			expect(reader.status).toBe('playing');
			await reader.follow('a', 'Câu một. Câu hai.');
			expect(said()).toEqual(['Câu một.', 'Câu hai.']);
			endClip();
			await vi.waitFor(() => expect(plays).toHaveLength(2));

			// Đọc kịp chữ thì chờ, vẫn là đang đọc.
			endClip();
			expect(reader.speaking('a')).toBe(true);
			await reader.follow('a', 'Câu một. Câu hai. Câu ba.', true);
			await vi.waitFor(() => expect(plays).toHaveLength(3));
			expect(said()).toEqual(['Câu một.', 'Câu hai.', 'Câu ba.']);
			endClip();
			expect(reader.status).toBe('idle');
		});

		it('kết thúc khi bản cuối không có gì thêm', async () => {
			const { reader } = setup();
			await reader.follow('a', 'Câu một.');
			endClip();
			await reader.follow('a', 'Câu một.', true);
			expect(reader.status).toBe('idle');
		});

		it('người dùng đã bấm dừng thì không tự đọc lại', async () => {
			const { reader, said } = setup();
			await reader.follow('a', 'Câu một.');
			reader.stop();
			await reader.follow('a', 'Câu một. Câu hai.', true);
			expect(said()).toEqual(['Câu một.']);
			expect(reader.status).toBe('idle');
		});

		it('chưa kêu được câu nào thì đọc lại khi có bản đầy đủ', async () => {
			const synthesizeSpeech = vi
				.fn()
				.mockRejectedValueOnce(new Error('TTS bận'))
				.mockRejectedValueOnce(new Error('TTS bận'))
				.mockResolvedValue(speechResponse());
			const reader = createReadAloud(() => fakeClient(synthesizeSpeech));
			await reader.follow('a', 'Câu một.');
			expect(plays).toHaveLength(0);
			await reader.follow('a', 'Câu một. Câu hai.', true);
			expect(plays).toHaveLength(1);
			expect(reader.error).toBe('');
		});

		it('đọc bản mới khi câu trả lời bị thay hẳn', async () => {
			const { reader, said } = setup();
			await reader.follow('a', 'Câu một.');
			await reader.follow('a', 'Chưa có dữ liệu.', true);
			expect(said()).toEqual(['Câu một.', 'Chưa có dữ liệu.']);
		});
	});
});
