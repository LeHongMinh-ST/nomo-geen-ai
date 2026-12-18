import { apiErrorMessage } from '#lib/kernel/api/errors';
import { isNavigatorOnline } from '#lib/offline';

export type VoiceInputStatus = 'idle' | 'requesting' | 'recording' | 'transcribing';

export interface VoiceInputOptions {
	transcribe: (audio: Blob) => Promise<{ transcript: string }>;
	onTranscript: (transcript: string) => void | Promise<void>;
	isOnline?: () => boolean;
}

export interface VoiceInputController {
	readonly status: VoiceInputStatus;
	readonly error: string;
	start(): Promise<void>;
	stop(): void;
	cancel(): void;
	clearError(): void;
}

export const voiceInputCopy = {
	unavailable: 'Thiết bị chưa hỗ trợ ghi âm. Cô có thể gõ chữ hoặc chọn câu gợi ý bên dưới.',
	denied: 'Chưa được cấp quyền mic. Cô có thể gõ chữ hoặc chọn câu gợi ý bên dưới.',
	openFailed: 'Không mở được mic. Cô có thể gõ chữ hoặc chọn câu gợi ý bên dưới.',
	offline: 'Chưa có mạng để chuyển lời. Cô có thể gõ chữ hoặc thử lại khi có mạng.',
	empty: 'Em chưa nghe rõ. Cô thử nói lại hoặc gõ chữ giúp em.',
	asrFailed: 'Chưa chuyển lời được. Cô có thể gõ chữ hoặc thử lại.',
} as const;

/**
 * Push-to-talk recorder + ASR upload for the AI Center composer. Every failure
 * (unsupported browser, denied permission, offline, empty or failed ASR) ends
 * back in `idle` with a visible error so text input and suggestion chips stay
 * usable.
 */
export function createVoiceInput(options: VoiceInputOptions): VoiceInputController {
	let status = $state<VoiceInputStatus>('idle');
	let error = $state('');
	let recorder: MediaRecorder | undefined;
	let stream: MediaStream | undefined;
	let chunks: Blob[] = [];
	let stopRequested = false;
	let disposed = false;
	let seq = 0;
	const isOnline = options.isOnline ?? isNavigatorOnline;

	function stopStream(): void {
		if (!stream) return;
		for (const track of stream.getTracks()) track.stop();
		stream = undefined;
	}

	function cleanup(): void {
		recorder = undefined;
		chunks = [];
		stopRequested = false;
		stopStream();
	}

	async function handleBlob(blob: Blob): Promise<void> {
		const requestId = ++seq;
		if (!blob.size) {
			error = voiceInputCopy.empty;
			status = 'idle';
			return;
		}
		if (!isOnline()) {
			error = voiceInputCopy.offline;
			status = 'idle';
			return;
		}
		status = 'transcribing';
		try {
			const result = await options.transcribe(blob);
			if (disposed || requestId !== seq) return;
			const transcript = (result.transcript ?? '').trim();
			if (!transcript) {
				error = voiceInputCopy.empty;
				status = 'idle';
				return;
			}
			await options.onTranscript(transcript);
			if (disposed || requestId !== seq) return;
			status = 'idle';
		} catch (cause) {
			if (disposed || requestId !== seq) return;
			error =
				cause instanceof Error || cause instanceof TypeError
					? apiErrorMessage(cause)
					: voiceInputCopy.asrFailed;
			status = 'idle';
		}
	}

	async function start(): Promise<void> {
		if (disposed || status !== 'idle') return;
		error = '';
		if (!isOnline()) {
			error = voiceInputCopy.offline;
			return;
		}
		if (
			typeof navigator === 'undefined' ||
			!navigator.mediaDevices?.getUserMedia ||
			typeof MediaRecorder === 'undefined'
		) {
			error = voiceInputCopy.unavailable;
			return;
		}
		status = 'requesting';
		try {
			const media = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (disposed || stopRequested) {
				stopRequested = false;
				for (const track of media.getTracks()) track.stop();
				if (status === 'requesting') status = 'idle';
				return;
			}
			stream = media;
			chunks = [];
			const mediaRecorder = new MediaRecorder(media);
			recorder = mediaRecorder;
			mediaRecorder.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};
			mediaRecorder.onstop = () => {
				const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
				cleanup();
				void handleBlob(blob);
			};
			mediaRecorder.start();
			status = 'recording';
		} catch (cause) {
			cleanup();
			const name = cause instanceof DOMException ? cause.name : '';
			error =
				name === 'NotAllowedError' || name === 'SecurityError'
					? voiceInputCopy.denied
					: voiceInputCopy.openFailed;
			status = 'idle';
		}
	}

	function stop(): void {
		if (status === 'requesting') {
			stopRequested = true;
			status = 'idle';
			return;
		}
		if (status === 'recording') {
			if (recorder?.state === 'recording') recorder.stop();
		}
	}

	function cancel(): void {
		seq += 1;
		cleanup();
		status = 'idle';
		error = '';
	}

	function clearError(): void {
		error = '';
	}

	return {
		get status() {
			return status;
		},
		get error() {
			return error;
		},
		start,
		stop,
		cancel,
		clearError,
	};
}
