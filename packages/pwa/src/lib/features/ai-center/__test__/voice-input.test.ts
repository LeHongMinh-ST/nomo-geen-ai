import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ApiClient } from '#lib/kernel/api';
import { createAiCenterController } from '../ai-center-controller.svelte';
import { createVoiceInput, encodeWav } from '../voice-input.svelte';

class FakeMediaRecorder {
	state = 'inactive';
	ondataavailable: ((event: BlobEvent) => void) | null = null;
	onstop: (() => void) | null = null;
	mimeType = 'audio/webm';
	stopCalls = 0;
	start() {
		this.state = 'recording';
		this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) } as BlobEvent);
	}
	stop() {
		this.stopCalls += 1;
		this.state = 'inactive';
		this.onstop?.();
	}
}

function stubUserMedia(getUserMedia: Mock) {
	Object.defineProperty(navigator, 'mediaDevices', {
		value: { getUserMedia },
		configurable: true,
	});
}

describe('AI Center voice input', () => {
	const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');

	afterEach(() => {
		vi.unstubAllGlobals();
		if (originalMediaDevices) {
			Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices);
		} else {
			Reflect.deleteProperty(navigator, 'mediaDevices');
		}
	});

	it('falls back to text input when microphone permission is denied', async () => {
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		stubUserMedia(vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')));
		const onTranscript = vi.fn();
		const voice = createVoiceInput({
			transcribe: vi.fn(),
			onTranscript,
		});

		await voice.start();

		expect(voice.status).toBe('idle');
		expect(voice.error).toMatch(/Chưa được cấp quyền mic/);
		expect(onTranscript).not.toHaveBeenCalled();

		const send = vi.fn().mockResolvedValue({
			kind: 'ANSWER',
			conversationId: 'conv-1',
			messageId: 'm1',
			answer: { text: 'Trả lời bằng chữ', answerKind: 'FALLBACK', citations: [] },
		});
		const controller = createAiCenterController({
			createAdvisoryConversation: vi.fn().mockResolvedValue({
				id: 'conv-1',
				householdId: 'hh-1',
				context: {},
				status: 'ACTIVE',
				createdAt: '2026-12-18T02:59:00.000Z',
				updatedAt: '2026-12-18T02:59:00.000Z',
			}),
			sendAssistantMessage: send,
		} as unknown as ApiClient);
		const turn = await controller.sendMessage('Gõ chữ thay vì nói');
		expect(turn?.answer?.conclusion).toBe('Trả lời bằng chữ');
		expect(send).toHaveBeenCalledOnce();
	});

	it('records, uploads through ASR and forwards the transcript', async () => {
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		const stopTrack = vi.fn();
		stubUserMedia(vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }));
		const transcribe = vi.fn().mockResolvedValue({ transcript: 'Sâu tơ trên cải ngọt' });
		const onTranscript = vi.fn().mockResolvedValue(undefined);
		const voice = createVoiceInput({ transcribe, onTranscript });

		await voice.start();
		expect(voice.status).toBe('recording');
		expect(voice.error).toBe('');

		voice.stop();
		await vi.waitFor(() => expect(onTranscript).toHaveBeenCalledWith('Sâu tơ trên cải ngọt'));

		expect(transcribe).toHaveBeenCalledOnce();
		expect(transcribe.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
		expect(stopTrack).toHaveBeenCalled();
		expect(voice.status).toBe('idle');
	});

	it('shows an ASR error and returns to idle instead of getting stuck', async () => {
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		stubUserMedia(vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }));
		const onTranscript = vi.fn();
		const voice = createVoiceInput({
			transcribe: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
			onTranscript,
		});

		await voice.start();
		voice.stop();

		await vi.waitFor(() => expect(voice.error).toMatch(/Không thể kết nối|Chưa nhận diện/));
		expect(voice.status).toBe('idle');
		expect(onTranscript).not.toHaveBeenCalled();
	});

	it('ignores a late getUserMedia resolution after cancel while requesting', async () => {
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		const mediaGate = Promise.withResolvers<{ getTracks: () => Array<{ stop: Mock }> }>();
		const stopTrack = vi.fn();
		stubUserMedia(vi.fn(() => mediaGate.promise));
		const transcribe = vi.fn();
		const onTranscript = vi.fn();
		const voice = createVoiceInput({ transcribe, onTranscript });

		const pendingStart = voice.start();
		expect(voice.status).toBe('requesting');

		voice.cancel();
		expect(voice.status).toBe('idle');

		mediaGate.resolve({ getTracks: () => [{ stop: stopTrack }] });
		await pendingStart;
		await Promise.resolve();

		expect(stopTrack).toHaveBeenCalledOnce();
		expect(transcribe).not.toHaveBeenCalled();
		expect(onTranscript).not.toHaveBeenCalled();
		expect(voice.status).toBe('idle');
	});

	it('stops the active recorder on cancel and ignores its onstop blob', async () => {
		const created: FakeMediaRecorder[] = [];
		class TrackingRecorder extends FakeMediaRecorder {
			constructor() {
				super();
				created.push(this);
			}
		}
		vi.stubGlobal('MediaRecorder', TrackingRecorder);
		const stopTrack = vi.fn();
		stubUserMedia(vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }));
		const transcribe = vi.fn();
		const onTranscript = vi.fn();
		const voice = createVoiceInput({ transcribe, onTranscript });

		await voice.start();
		expect(voice.status).toBe('recording');

		voice.cancel();
		await Promise.resolve();

		expect(created[0]?.stopCalls).toBe(1);
		expect(stopTrack).toHaveBeenCalled();
		expect(transcribe).not.toHaveBeenCalled();
		expect(onTranscript).not.toHaveBeenCalled();
		expect(voice.status).toBe('idle');
	});

	it('ignores a late transcription result after cancel while transcribing', async () => {
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		stubUserMedia(vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }));
		const transcriptionGate = Promise.withResolvers<{ transcript: string }>();
		const transcribe = vi.fn(() => transcriptionGate.promise);
		const onTranscript = vi.fn();
		const voice = createVoiceInput({ transcribe, onTranscript });

		await voice.start();
		voice.stop();
		expect(voice.status).toBe('transcribing');

		voice.cancel();
		expect(voice.status).toBe('idle');
		transcriptionGate.resolve({ transcript: 'Nội dung đã hủy' });
		await Promise.resolve();
		await Promise.resolve();

		expect(onTranscript).not.toHaveBeenCalled();
		expect(voice.status).toBe('idle');
	});

	it('uses browser speech recognition when server ASR is a local dev stub', async () => {
		const instances: FakeSpeechRecognition[] = [];
		class FakeSpeechRecognition {
			lang = '';
			interimResults = false;
			continuous = false;
			maxAlternatives = 1;
			onresult:
				| ((event: {
						resultIndex: number;
						results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }>;
				  }) => void)
				| null = null;
			onerror: ((event: { error?: string }) => void) | null = null;
			onend: (() => void) | null = null;
			start = vi.fn();
			stop = vi.fn();
			abort = vi.fn();
			constructor() {
				instances.push(this);
			}
		}
		vi.stubGlobal('SpeechRecognition', FakeSpeechRecognition);
		const onTranscript = vi.fn().mockResolvedValue(undefined);
		const onInterim = vi.fn();
		const voice = createVoiceInput({
			transcribe: vi.fn(),
			onTranscript,
			onInterim,
			preferBrowserSpeech: () => true,
		});

		await voice.start();
		expect(voice.status).toBe('recording');
		const recognition = instances[0];
		expect(recognition?.lang).toBe('vi-VN');
		expect(recognition?.start).toHaveBeenCalledOnce();

		recognition?.onresult?.({
			resultIndex: 0,
			results: [{ isFinal: false, 0: { transcript: 'Sâu tơ' } }],
		});
		expect(onInterim).toHaveBeenCalledWith('Sâu tơ');
		recognition?.onresult?.({
			resultIndex: 0,
			results: [{ isFinal: true, 0: { transcript: 'Sâu tơ trên cải ngọt' } }],
		});
		await vi.waitFor(() => expect(onTranscript).toHaveBeenCalledWith('Sâu tơ trên cải ngọt'));
		await vi.waitFor(() => expect(voice.status).toBe('idle'));
	});

	it('encodes recorded samples as mono 16-bit WAV for server ASR', async () => {
		const wav = encodeWav(new Float32Array([0, 0.5, -0.5]), 16000);
		expect(wav.type).toBe('audio/wav');
		const bytes = await wav.arrayBuffer();
		expect(new TextDecoder().decode(new Uint8Array(bytes, 0, 4))).toBe('RIFF');
		expect(new TextDecoder().decode(new Uint8Array(bytes, 8, 4))).toBe('WAVE');
		const view = new DataView(bytes);
		expect(view.getUint16(20, true)).toBe(1);
		expect(view.getUint16(22, true)).toBe(1);
		expect(view.getUint32(24, true)).toBe(16000);
		expect(view.getUint16(34, true)).toBe(16);
		expect(view.getUint32(40, true)).toBe(6);
	});

	it('tự dừng sau 1,2 giây im lặng và gửi bản ghi 16 kHz', async () => {
		vi.useFakeTimers();
		let level = 128;
		class FakeAudioContext {
			sampleRate: number;
			constructor(options?: { sampleRate?: number }) {
				this.sampleRate = options?.sampleRate ?? 48_000;
			}
			createMediaStreamSource = () => ({ connect: () => {} });
			createAnalyser = () => ({
				fftSize: 0,
				getByteTimeDomainData: (data: Uint8Array) => data.fill(level),
			});
			decodeAudioData = async () => ({
				sampleRate: this.sampleRate,
				getChannelData: () => new Float32Array(this.sampleRate),
			});
			close = async () => {};
		}
		vi.stubGlobal('AudioContext', FakeAudioContext);
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		stubUserMedia(
			vi.fn().mockResolvedValue({
				getTracks: () => [{ stop: vi.fn() }],
				getAudioTracks: () => [{}],
			}),
		);
		const transcribe = vi.fn().mockResolvedValue({ transcript: 'Xin chào' });
		const voice = createVoiceInput({ transcribe, onTranscript: vi.fn() });
		try {
			await voice.start();
			level = 160;
			await vi.advanceTimersByTimeAsync(300);
			level = 128;
			await vi.advanceTimersByTimeAsync(1100);
			expect(voice.status).toBe('recording');
			await vi.advanceTimersByTimeAsync(300);
			expect(voice.status).not.toBe('recording');
		} finally {
			vi.useRealTimers();
		}
		await vi.waitFor(() => expect(transcribe).toHaveBeenCalledOnce());
		const sent = transcribe.mock.calls[0]?.[0] as Blob;
		expect(new DataView(await sent.arrayBuffer()).getUint32(24, true)).toBe(16_000);
	});

	describe('gửi nhận dạng sớm khi vừa ngừng nói', () => {
		let level = 128;

		class SlicingRecorder extends EventTarget {
			state = 'inactive';
			mimeType = 'audio/webm';
			ondataavailable: ((event: BlobEvent) => void) | null = null;
			onstop: (() => void) | null = null;
			start() {
				this.state = 'recording';
			}
			requestData() {
				this.emit();
			}
			stop() {
				this.state = 'inactive';
				this.emit();
				this.onstop?.();
			}
			private emit() {
				const event = Object.assign(new Event('dataavailable'), { data: new Blob(['audio']) });
				this.ondataavailable?.(event as unknown as BlobEvent);
				this.dispatchEvent(event);
			}
		}

		async function startSpeaking(transcribe: Mock, onTranscript: Mock) {
			vi.useFakeTimers();
			vi.stubGlobal(
				'AudioContext',
				class {
					createMediaStreamSource = () => ({ connect: () => {} });
					createAnalyser = () => ({
						fftSize: 0,
						getByteTimeDomainData: (data: Uint8Array) => data.fill(level),
					});
					decodeAudioData = async () => ({
						sampleRate: 16_000,
						getChannelData: () => new Float32Array(16),
					});
					close = async () => {};
				},
			);
			vi.stubGlobal('MediaRecorder', SlicingRecorder);
			stubUserMedia(
				vi.fn().mockResolvedValue({
					getTracks: () => [{ stop: vi.fn() }],
					getAudioTracks: () => [{}],
				}),
			);
			const voice = createVoiceInput({ transcribe, onTranscript });
			await voice.start();
			level = 160;
			await vi.advanceTimersByTimeAsync(300);
			level = 128;
			return voice;
		}

		afterEach(() => {
			level = 128;
			vi.useRealTimers();
		});

		it('dùng luôn kết quả gửi sớm nếu người dùng im lặng, nhưng không gửi câu trước 1,2 giây', async () => {
			const transcribe = vi.fn().mockResolvedValue({ transcript: 'Xin chào' });
			const onTranscript = vi.fn();
			const voice = await startSpeaking(transcribe, onTranscript);

			await vi.advanceTimersByTimeAsync(800);
			expect(transcribe).toHaveBeenCalledOnce();
			expect(voice.status).toBe('recording');
			expect(onTranscript).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(700);
			expect(onTranscript).toHaveBeenCalledExactlyOnceWith('Xin chào');
			expect(transcribe).toHaveBeenCalledOnce();
			expect(voice.status).toBe('idle');
		});

		it('bỏ kết quả gửi sớm khi người dùng nói tiếp, và không gửi sớm lần hai', async () => {
			const transcribe = vi
				.fn()
				.mockResolvedValueOnce({ transcript: 'Trồng cải' })
				.mockResolvedValueOnce({ transcript: 'Trồng cải hai mươi mét vuông' });
			const onTranscript = vi.fn();
			await startSpeaking(transcribe, onTranscript);

			await vi.advanceTimersByTimeAsync(800);
			level = 160;
			await vi.advanceTimersByTimeAsync(300);
			level = 128;
			await vi.advanceTimersByTimeAsync(1000);
			expect(transcribe).toHaveBeenCalledOnce();

			await vi.advanceTimersByTimeAsync(500);
			expect(onTranscript).toHaveBeenCalledExactlyOnceWith('Trồng cải hai mươi mét vuông');
			expect(transcribe).toHaveBeenCalledTimes(2);
		});

		it('gửi lại cả bản ghi khi lần gửi sớm bị lỗi', async () => {
			const transcribe = vi
				.fn()
				.mockRejectedValueOnce(new TypeError('Failed to fetch'))
				.mockResolvedValueOnce({ transcript: 'Xin chào' });
			const onTranscript = vi.fn();
			const voice = await startSpeaking(transcribe, onTranscript);

			await vi.advanceTimersByTimeAsync(1500);
			expect(onTranscript).toHaveBeenCalledExactlyOnceWith('Xin chào');
			expect(voice.error).toBe('');
		});
	});

	it('surfaces a clear message for an empty transcript', async () => {
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		stubUserMedia(vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }));
		const voice = createVoiceInput({
			transcribe: vi.fn().mockResolvedValue({ transcript: '   ' }),
			onTranscript: vi.fn(),
		});

		await voice.start();
		voice.stop();

		await vi.waitFor(() => expect(voice.error).toMatch(/Mình chưa nghe rõ/));
		expect(voice.status).toBe('idle');
	});
});
