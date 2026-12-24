import { apiErrorMessage } from '#lib/kernel/api/errors';
import { isNavigatorOnline } from '#lib/offline';
import { aiCenterCopy } from './ai-center-constants';

export type VoiceInputStatus = 'idle' | 'requesting' | 'recording' | 'transcribing';

interface BrowserSpeechResult {
	isFinal: boolean;
	0?: { transcript?: string };
}

interface BrowserSpeechEvent {
	resultIndex: number;
	results: ArrayLike<BrowserSpeechResult>;
}

interface BrowserSpeechRecognition {
	lang: string;
	interimResults: boolean;
	continuous: boolean;
	maxAlternatives: number;
	onresult: ((event: BrowserSpeechEvent) => void) | null;
	onerror: ((event: { error?: string }) => void) | null;
	onend: (() => void) | null;
	start(): void;
	stop(): void;
	abort(): void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function browserSpeechRecognition(): BrowserSpeechRecognitionCtor | undefined {
	const scope = globalThis as unknown as {
		SpeechRecognition?: BrowserSpeechRecognitionCtor;
		webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
	};
	return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

export interface VoiceInputOptions {
	transcribe: (audio: Blob) => Promise<{ transcript: string }>;
	onTranscript: (transcript: string) => void | Promise<void>;
	/** Live partial text while the user speaks (browser speech mode). */
	onInterim?: (transcript: string) => void;
	/** Use the browser speech recognizer when the server ASR is a local dev stub. */
	preferBrowserSpeech?: () => boolean;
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

function writeAscii(view: DataView, offset: number, text: string): void {
	for (let index = 0; index < text.length; index += 1) {
		view.setUint8(offset + index, text.charCodeAt(index));
	}
}

/** Encode mono PCM samples as 16-bit WAV; server ASR providers reject browser WebM. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
	const buffer = new ArrayBuffer(44 + samples.length * 2);
	const view = new DataView(buffer);
	writeAscii(view, 0, 'RIFF');
	view.setUint32(4, 36 + samples.length * 2, true);
	writeAscii(view, 8, 'WAVE');
	writeAscii(view, 12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeAscii(view, 36, 'data');
	view.setUint32(40, samples.length * 2, true);
	let offset = 44;
	for (const sample of samples) {
		const clamped = Math.max(-1, Math.min(1, sample));
		view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
		offset += 2;
	}
	return new Blob([buffer], { type: 'audio/wav' });
}

/** Đủ cho nhận dạng giọng nói; file nhẹ bằng 1/3 bản 48 kHz của mic. */
const ASR_SAMPLE_RATE = 16_000;
/** Im lặng chừng này sau khi đã nghe tiếng nói thì coi như nói xong. */
const SILENCE_STOP_MS = 1200;
/** Im lặng chừng này thì gửi nhận dạng trước, trong lúc vẫn chờ xem người dùng có nói tiếp không. */
const EARLY_SEND_MS = 600;
const SPEECH_LEVEL = 0.02;
/** Thấp hơn SPEECH_LEVEL: tiếng nhỏ dần cuối câu cũng đủ để bỏ bản gửi sớm. */
const QUIET_LEVEL = 0.012;

/** decodeAudioData tự đổi về tần số của context; trình duyệt cũ không nhận thì giữ nguyên. */
function decodingContext(AudioCtx: typeof AudioContext): BaseAudioContext {
	try {
		// Không mở thêm đường ra loa khi mic còn đang ghi.
		if (typeof OfflineAudioContext !== 'undefined') {
			return new OfflineAudioContext(1, 1, ASR_SAMPLE_RATE);
		}
		return new AudioCtx({ sampleRate: ASR_SAMPLE_RATE });
	} catch {
		return new AudioCtx();
	}
}

async function toWavBlob(blob: Blob): Promise<Blob> {
	if (blob.type === 'audio/wav') return blob;
	const scope = globalThis as unknown as {
		AudioContext?: typeof AudioContext;
		webkitAudioContext?: typeof AudioContext;
	};
	const AudioCtx = scope.AudioContext ?? scope.webkitAudioContext;
	if (!AudioCtx) return blob;
	let context: BaseAudioContext | undefined;
	try {
		context = decodingContext(AudioCtx);
		const decoded = await context.decodeAudioData(await blob.arrayBuffer());
		return encodeWav(decoded.getChannelData(0), decoded.sampleRate);
	} catch {
		return blob;
	} finally {
		if (context && 'close' in context) {
			void (context as AudioContext).close().catch(() => {});
		}
	}
}

export const voiceInputCopy = aiCenterCopy.voiceInput;

/**
 * Push-to-talk recorder + ASR upload for the AI Center composer. Every failure
 * (unsupported browser, denied permission, offline, empty or failed ASR) ends
 * back in `idle` with a visible error so text input and suggestion chips stay
 * usable.
 *
 * A generation guard (bumped by every start and every cancel) makes stale
 * getUserMedia resolutions, recorder chunks/onstop callbacks and in-flight
 * transcription results harmless after the user cancels or starts over.
 */
export function createVoiceInput(options: VoiceInputOptions): VoiceInputController {
	let status = $state<VoiceInputStatus>('idle');
	let error = $state('');
	let recorder: MediaRecorder | undefined;
	let stream: MediaStream | undefined;
	let recognition: BrowserSpeechRecognition | undefined;
	let silenceTimer: ReturnType<typeof setInterval> | undefined;
	let audioContext: AudioContext | undefined;
	let chunks: Blob[] = [];
	/** Bản nhận dạng gửi sớm; null khi hỏng, và chỉ dùng nếu sau đó người dùng im lặng. */
	let early: Promise<string | null> | undefined;
	let disposed = false;
	let generation = 0;
	const isOnline = options.isOnline ?? isNavigatorOnline;

	function stopStream(): void {
		if (!stream) return;
		for (const track of stream.getTracks()) track.stop();
		stream = undefined;
	}

	function clearSilenceWatcher(): void {
		if (silenceTimer !== undefined) {
			clearInterval(silenceTimer);
			silenceTimer = undefined;
		}
		if (audioContext) {
			void audioContext.close().catch(() => {});
			audioContext = undefined;
		}
	}

	function stopRecorder(): void {
		const activeRecorder = recorder;
		if (!activeRecorder || activeRecorder.state === 'inactive') return;
		try {
			activeRecorder.stop();
		} catch {
			// Recorder already stopped; cleanup below still runs.
		}
	}

	function cleanup(): void {
		clearSilenceWatcher();
		recorder = undefined;
		chunks = [];
		early = undefined;
		stopStream();
	}

	/** Phần đã ghi tới lúc này, hoặc null nếu trình duyệt không cắt được. */
	function recordedSoFar(active: MediaRecorder): Promise<Blob | null> {
		return new Promise((resolve) => {
			if (typeof active.requestData !== 'function') {
				resolve(null);
				return;
			}
			active.addEventListener(
				'dataavailable',
				() => resolve(new Blob(chunks, { type: active.mimeType || 'audio/webm' })),
				{ once: true },
			);
			active.requestData();
		});
	}

	/** Mọi lỗi ở đây đều im lặng: bản ghi đầy đủ vẫn được gửi như thường. */
	async function transcribeEarly(active: MediaRecorder, run: number): Promise<string | null> {
		try {
			const blob = await recordedSoFar(active);
			if (!blob?.size || !isOnline()) return null;
			const wav = await toWavBlob(blob);
			if (wav.type !== 'audio/wav' || disposed || run !== generation) return null;
			return (await options.transcribe(wav)).transcript?.trim() || null;
		} catch {
			return null;
		}
	}

	function startSilenceWatcher(media: MediaStream, run: number): void {
		const scope = globalThis as unknown as {
			AudioContext?: typeof AudioContext;
			webkitAudioContext?: typeof AudioContext;
		};
		const AudioCtx = scope.AudioContext ?? scope.webkitAudioContext;
		if (!AudioCtx || typeof media.getAudioTracks !== 'function') return;
		let context: AudioContext;
		try {
			context = new AudioCtx();
		} catch {
			return;
		}
		try {
			const source = context.createMediaStreamSource(media);
			const analyser = context.createAnalyser();
			analyser.fftSize = 1024;
			source.connect(analyser);
			const data = new Uint8Array(new ArrayBuffer(analyser.fftSize));
			let heardSpeech = false;
			let silentSince = 0;
			// Mỗi câu chỉ gửi sớm một lần: STT có hạn mức ngày và xử lý lần lượt từng bản.
			let sentEarly = false;
			silenceTimer = setInterval(() => {
				if (disposed || run !== generation || status !== 'recording') {
					clearSilenceWatcher();
					return;
				}
				analyser.getByteTimeDomainData(data);
				let sum = 0;
				for (const sample of data) {
					const centered = (sample - 128) / 128;
					sum += centered * centered;
				}
				const rms = Math.sqrt(sum / data.length);
				if (rms > QUIET_LEVEL) early = undefined;
				if (rms > SPEECH_LEVEL) {
					heardSpeech = true;
					silentSince = 0;
					return;
				}
				if (!heardSpeech) return;
				if (silentSince === 0) silentSince = Date.now();
				const silentFor = Date.now() - silentSince;
				if (silentFor >= SILENCE_STOP_MS) {
					stopRecorder();
				} else if (silentFor >= EARLY_SEND_MS && !sentEarly && recorder) {
					sentEarly = true;
					early = transcribeEarly(recorder, run);
				}
			}, 100);
			audioContext = context;
		} catch {
			void context.close().catch(() => {});
		}
	}

	async function submitTranscript(transcript: string, run: number): Promise<void> {
		if (disposed || run !== generation) return;
		status = 'transcribing';
		try {
			await options.onTranscript(transcript);
			if (disposed || run !== generation) return;
			status = 'idle';
		} catch (cause) {
			if (disposed || run !== generation) return;
			error =
				cause instanceof Error || cause instanceof TypeError
					? apiErrorMessage(cause)
					: voiceInputCopy.asrFailed;
			status = 'idle';
		}
	}

	async function transcribeFull(blob: Blob, run: number): Promise<string> {
		const uploadBlob = await toWavBlob(blob);
		if (disposed || run !== generation) return '';
		return ((await options.transcribe(uploadBlob)).transcript ?? '').trim();
	}

	async function handleBlob(
		blob: Blob,
		run: number,
		sentEarly?: Promise<string | null>,
	): Promise<void> {
		if (disposed || run !== generation) return;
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
			const heardEarly = await sentEarly;
			if (disposed || run !== generation) return;
			const transcript = heardEarly || (await transcribeFull(blob, run));
			if (disposed || run !== generation) return;
			if (!transcript) {
				error = voiceInputCopy.empty;
				status = 'idle';
				return;
			}
			await submitTranscript(transcript, run);
		} catch (cause) {
			if (disposed || run !== generation) return;
			error =
				cause instanceof Error || cause instanceof TypeError
					? apiErrorMessage(cause)
					: voiceInputCopy.asrFailed;
			status = 'idle';
		}
	}

	function startBrowserSpeech(run: number, Ctor: BrowserSpeechRecognitionCtor): void {
		let settled = false;
		let active: BrowserSpeechRecognition;
		try {
			active = new Ctor();
		} catch {
			error = voiceInputCopy.openFailed;
			status = 'idle';
			return;
		}
		active.lang = 'vi-VN';
		active.interimResults = true;
		active.continuous = false;
		active.maxAlternatives = 1;
		active.onresult = (event) => {
			if (disposed || run !== generation) return;
			let interim = '';
			let finalText = '';
			for (let index = event.resultIndex; index < event.results.length; index += 1) {
				const result = event.results[index];
				const transcript = result?.[0]?.transcript ?? '';
				if (!transcript) continue;
				if (result.isFinal) finalText += transcript;
				else interim += transcript;
			}
			if (interim.trim()) options.onInterim?.(interim.trim());
			const transcript = finalText.trim();
			if (!transcript || settled) return;
			settled = true;
			recognition = undefined;
			void submitTranscript(transcript, run);
		};
		active.onerror = (event) => {
			if (disposed || run !== generation || settled) return;
			settled = true;
			recognition = undefined;
			const name = event.error ?? '';
			error =
				name === 'not-allowed' || name === 'service-not-allowed'
					? voiceInputCopy.denied
					: name === 'no-speech'
						? voiceInputCopy.empty
						: voiceInputCopy.asrFailed;
			status = 'idle';
		};
		active.onend = () => {
			if (disposed || run !== generation || settled) return;
			settled = true;
			recognition = undefined;
			if (status === 'recording' || status === 'requesting' || status === 'transcribing') {
				status = 'idle';
				if (!error) error = voiceInputCopy.empty;
			}
		};
		try {
			active.start();
			recognition = active;
			status = 'recording';
		} catch {
			recognition = undefined;
			error = voiceInputCopy.openFailed;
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
		const run = ++generation;
		if (options.preferBrowserSpeech?.()) {
			const Ctor = browserSpeechRecognition();
			if (Ctor) {
				status = 'requesting';
				startBrowserSpeech(run, Ctor);
				return;
			}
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
			if (disposed || run !== generation) {
				for (const track of media.getTracks()) track.stop();
				return;
			}
			stream = media;
			chunks = [];
			const mediaRecorder = new MediaRecorder(media);
			recorder = mediaRecorder;
			mediaRecorder.ondataavailable = (event) => {
				if (disposed || run !== generation) return;
				if (event.data.size > 0) chunks.push(event.data);
			};
			mediaRecorder.onstop = () => {
				if (disposed || run !== generation) return;
				const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
				const sentEarly = early;
				cleanup();
				void handleBlob(blob, run, sentEarly);
			};
			mediaRecorder.start();
			status = 'recording';
			startSilenceWatcher(media, run);
		} catch (cause) {
			if (disposed || run !== generation) return;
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
		if (recognition) {
			if (status === 'recording' || status === 'requesting') {
				status = 'transcribing';
				try {
					recognition.stop();
				} catch {
					recognition = undefined;
					status = 'idle';
				}
			}
			return;
		}
		if (status === 'requesting') {
			generation += 1;
			cleanup();
			status = 'idle';
			return;
		}
		if (status === 'recording') {
			stopRecorder();
		}
	}

	function cancel(): void {
		generation += 1;
		if (recognition) {
			try {
				recognition.abort();
			} catch {
				// Recognition already ended; cleanup below still runs.
			}
			recognition = undefined;
		}
		stopRecorder();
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
