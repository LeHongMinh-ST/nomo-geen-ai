import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import type { ApiClient } from '#lib/kernel/api';
import { createAiCenterController } from '../ai-center-controller.svelte';
import { createVoiceInput } from '../voice-input.svelte';

class FakeMediaRecorder {
	state = 'inactive';
	ondataavailable: ((event: BlobEvent) => void) | null = null;
	onstop: (() => void) | null = null;
	mimeType = 'audio/webm';
	start() {
		this.state = 'recording';
		this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) } as BlobEvent);
	}
	stop() {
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

		await vi.waitFor(() => expect(voice.error).toMatch(/Không thể kết nối|Chưa chuyển lời/));
		expect(voice.status).toBe('idle');
		expect(onTranscript).not.toHaveBeenCalled();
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

		await vi.waitFor(() => expect(voice.error).toMatch(/Em chưa nghe rõ/));
		expect(voice.status).toBe('idle');
	});
});
