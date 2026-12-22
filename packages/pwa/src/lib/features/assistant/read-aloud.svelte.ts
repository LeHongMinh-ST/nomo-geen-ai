import type { SpeechTtsStatusResponse } from '#lib/kernel/api';
import type { ApiClient } from '#lib/kernel/api/client';
import type { VoiceRegion } from '#lib/kernel/settings/app-settings';
import { loadAppSettings } from '#lib/kernel/settings/app-settings';
import { API_BASE_URL } from '$app/env/public';

export type ReadAloudStatus = 'idle' | 'loading' | 'playing';

export interface ReadAloudController {
	readonly activeId: string | null;
	readonly status: ReadAloudStatus;
	readonly error: string;
	readonly progress: number;
	speaking(id?: string): boolean;
	toggle(id: string, text: string): Promise<void>;
	/** Start reading a piece of content regardless of whether it is already active. */
	say(id: string, text: string): Promise<void>;
	stop(): void;
}

export interface ReadAloudOptions {
	/** Force browser SpeechSynthesis even before the TTS status is fetched. */
	preferBrowserSpeech?: () => boolean;
	/** Voice dialect preference; defaults to the device-scoped app setting. */
	voiceRegion?: () => VoiceRegion;
}

const REGION_VOICE_HINTS: Record<VoiceRegion, string[]> = {
	bac: ['mien bac', 'ha noi', 'hanoi', 'north', 'bac'],
	trung: ['mien trung', 'da nang', 'hue', 'central', 'trung'],
	nam: ['mien nam', 'sai gon', 'ho chi minh', 'south', 'nam'],
};

/** Pick a Vietnamese browser voice closest to the selected region dialect. */
function voiceSearchText(value: string): string {
	return value
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();
}

export function selectVietnameseVoice(
	voices: ReadonlyArray<{ name: string; lang: string; voiceURI: string }>,
	region: VoiceRegion,
): { name: string; lang: string; voiceURI: string } | undefined {
	const vietnamese = voices.filter((voice) => voice.lang?.toLowerCase().startsWith('vi'));
	if (vietnamese.length === 0) return undefined;
	const hints = REGION_VOICE_HINTS[region];
	const match = vietnamese.find((voice) => {
		const label = voiceSearchText(`${voice.name} ${voice.voiceURI}`);
		return hints.some((hint) => label.includes(hint));
	});
	return match ?? vietnamese[0];
}

const PLAYBACK_ERROR = 'Chưa phát được âm thanh đọc câu trả lời. Vui lòng thử lại.';
const EMPTY_ERROR = 'Không có nội dung để đọc.';

const SPEECH_CHUNK_CHARS = 200;

/**
 * Tách bài dài thành đoạn theo câu để có tiếng sớm: đoạn đầu là câu đầu, các đoạn
 * sau gộp tới ~200 ký tự. Số thập phân và ngày tháng không bị cắt.
 */
export function speechChunks(text: string): string[] {
	if (text.length <= SPEECH_CHUNK_CHARS) return [text];
	const chunks: string[] = [];
	for (const sentence of text.split(/(?<=[.!?;:])\s+|\n+/)) {
		if (!sentence.trim()) continue;
		const last = chunks.length - 1;
		if (last > 0 && chunks[last].length + sentence.length < SPEECH_CHUNK_CHARS) {
			chunks[last] += ` ${sentence}`;
		} else {
			chunks.push(sentence);
		}
	}
	return chunks;
}

/** Resolve the signed media URL returned by `/speech/tts` against the API origin. */
export function resolveSpeechAudioUrl(url: string, baseUrl = API_BASE_URL): string {
	const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
	const base = new URL(baseUrl, origin);
	return new URL(url, base.origin).toString();
}

interface BrowserSpeechScope {
	speechSynthesis?: SpeechSynthesis;
	SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
}

function browserSpeechScope(): BrowserSpeechScope | undefined {
	const scope = globalThis as unknown as BrowserSpeechScope;
	if (!scope.speechSynthesis || !scope.SpeechSynthesisUtterance) return undefined;
	return scope;
}

export interface BrowserVoiceOption {
	name: string;
	lang: string;
	voiceURI: string;
}

/** Vietnamese voices exposed by the current browser/OS. */
export function listVietnameseVoices(): BrowserVoiceOption[] {
	const scope = browserSpeechScope();
	if (!scope?.speechSynthesis) return [];
	try {
		return scope.speechSynthesis
			.getVoices()
			.filter((voice) => voice.lang?.toLowerCase().startsWith('vi'))
			.map((voice) => ({
				name: voice.name,
				lang: voice.lang,
				voiceURI: voice.voiceURI,
			}));
	} catch {
		return [];
	}
}

/**
 * Shared read-aloud state for Advisory answers: calls POST /speech/tts with the
 * signed-in client, plays the returned audio, cancels stale requests, and maps
 * synthesis/playback failures to one visible error message. When the server
 * TTS route is the local dev tone stub, Vietnamese browser speech synthesis is
 * used so the content is actually spoken; if no browser voice exists it falls
 * back to the server audio path.
 */
export function createReadAloud(
	resolveClient: () => ApiClient | Promise<ApiClient>,
	options: ReadAloudOptions = {},
): ReadAloudController {
	let activeId = $state<string | null>(null);
	let status = $state<ReadAloudStatus>('idle');
	let error = $state('');
	let progress = $state(0);
	let audio: HTMLAudioElement | null = null;
	let progressFrame: number | null = null;
	/** Phần của đoạn đang phát trong toàn bài, để `progress` chạy liền 0 → 1. */
	let chunkRange = { start: 0, size: 1 };
	let requestSeq = 0;
	let ttsStatus: SpeechTtsStatusResponse | null = null;
	let ttsStatusLoaded = false;

	function stopProgressFrame(): void {
		if (progressFrame !== null && typeof cancelAnimationFrame === 'function') {
			cancelAnimationFrame(progressFrame);
		}
		progressFrame = null;
	}

	function updateAudioProgress(player: HTMLAudioElement, requestId: number): void {
		if (audio !== player || requestId !== requestSeq) return;
		const duration = player.duration;
		if (Number.isFinite(duration) && duration > 0) {
			const played = Math.min(1, player.currentTime / duration);
			progress = Math.min(1, chunkRange.start + played * chunkRange.size);
		}
	}

	function startProgressFrame(player: HTMLAudioElement, requestId: number): void {
		if (progressFrame !== null || typeof requestAnimationFrame !== 'function') return;
		if (!Number.isFinite(player.duration) || player.duration <= 0) return;
		const tick = (): void => {
			progressFrame = null;
			if (audio !== player || requestId !== requestSeq) return;
			updateAudioProgress(player, requestId);
			if (audio === player && requestId === requestSeq) {
				progressFrame = requestAnimationFrame(tick);
			}
		};
		progressFrame = requestAnimationFrame(tick);
	}

	function releaseAudio(): void {
		stopProgressFrame();
		if (!audio) return;
		const current = audio;
		audio = null;
		current.onended = null;
		current.onerror = null;
		current.onloadedmetadata = null;
		current.ontimeupdate = null;
		current.pause();
	}

	function stopBrowserSpeech(): void {
		const scope = browserSpeechScope();
		if (!scope?.speechSynthesis) return;
		try {
			scope.speechSynthesis.cancel();
		} catch {
			// Synthesis already stopped or unavailable.
		}
	}

	function finish(): void {
		releaseAudio();
		stopBrowserSpeech();
		activeId = null;
		status = 'idle';
		progress = 0;
	}

	function stop(): void {
		requestSeq += 1;
		finish();
		error = '';
	}

	async function loadTtsStatus(client: ApiClient): Promise<string | undefined> {
		if (!ttsStatusLoaded) {
			ttsStatusLoaded = true;
			try {
				ttsStatus = typeof client.getTtsStatus === 'function' ? await client.getTtsStatus() : null;
			} catch {
				ttsStatus = null;
			}
		}
		const region = options.voiceRegion?.() ?? loadAppSettings().voiceRegion;
		return ttsStatus?.regionVoices?.[region];
	}

	async function prefersBrowserSpeech(client: ApiClient): Promise<boolean> {
		if (options.preferBrowserSpeech?.()) return true;
		if (!ttsStatusLoaded) {
			ttsStatusLoaded = true;
			try {
				ttsStatus = typeof client.getTtsStatus === 'function' ? await client.getTtsStatus() : null;
			} catch {
				ttsStatus = null;
			}
		}
		return Boolean(ttsStatus?.localFallback);
	}

	function waitForBrowserVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
		try {
			const current = synth.getVoices();
			if (current.some((voice) => voice.lang?.toLowerCase().startsWith('vi'))) {
				return Promise.resolve(current);
			}
		} catch {
			return Promise.resolve([]);
		}
		return new Promise((resolve) => {
			let settled = false;
			const finish = (): void => {
				if (settled) return;
				settled = true;
				try {
					synth.removeEventListener('voiceschanged', onChange);
				} catch {
					// Older browsers may not support removeEventListener.
				}
				try {
					resolve(synth.getVoices());
				} catch {
					resolve([]);
				}
			};
			const onChange = (): void => {
				try {
					if (synth.getVoices().some((voice) => voice.lang?.toLowerCase().startsWith('vi'))) {
						finish();
					}
				} catch {
					finish();
				}
			};
			try {
				synth.addEventListener('voiceschanged', onChange);
			} catch {
				// Event API unavailable; fallback to timeout below.
			}
			setTimeout(finish, 1500);
		});
	}

	async function speakWithBrowser(
		id: string,
		content: string,
		requestId: number,
	): Promise<boolean> {
		const scope = browserSpeechScope();
		if (!scope?.speechSynthesis || !scope.SpeechSynthesisUtterance) return false;
		let utterance: SpeechSynthesisUtterance;
		try {
			utterance = new scope.SpeechSynthesisUtterance(content);
		} catch {
			return false;
		}
		const region = options.voiceRegion?.() ?? loadAppSettings().voiceRegion;
		const voices = await waitForBrowserVoices(scope.speechSynthesis);
		if (requestId !== requestSeq) return false;
		try {
			const voice = selectVietnameseVoice(voices, region);
			if (voice) {
				utterance.voice = voice as SpeechSynthesisVoice;
				utterance.lang = voice.lang || 'vi-VN';
			} else {
				utterance.lang = 'vi-VN';
			}
		} catch {
			// Voice list may be empty until the browser initializes it.
			utterance.lang = 'vi-VN';
		}
		utterance.rate = 1;
		utterance.onboundary = (event) => {
			if (requestId !== requestSeq || activeId !== id) return;
			progress = Math.min(1, event.charIndex / Math.max(1, content.length));
		};
		utterance.onend = () => {
			if (requestId !== requestSeq || activeId !== id) return;
			finish();
		};
		utterance.onerror = () => {
			if (requestId !== requestSeq || activeId !== id) return;
			finish();
			error = PLAYBACK_ERROR;
		};
		try {
			scope.speechSynthesis.cancel();
			scope.speechSynthesis.speak(utterance);
		} catch {
			return false;
		}
		status = 'playing';
		return true;
	}

	/** Phát từ đoạn `index`; trả về khi đoạn đó bắt đầu phát, các đoạn sau tự nối tiếp. */
	async function playChunks(
		chunks: string[],
		index: number,
		synthesis: ReturnType<ApiClient['synthesizeSpeech']>,
		synthesize: (chunk: string) => ReturnType<ApiClient['synthesizeSpeech']>,
		requestId: number,
	): Promise<void> {
		const fail = (cause?: unknown): void => {
			if (requestId !== requestSeq) return;
			finish();
			error = cause instanceof Error && cause.message ? cause.message : PLAYBACK_ERROR;
		};
		let url: string;
		try {
			url = resolveSpeechAudioUrl((await synthesis).audio.url);
		} catch (cause) {
			fail(cause);
			return;
		}
		if (requestId !== requestSeq) return;
		const next = chunks[index + 1];
		// Tải sẵn đoạn kế trong lúc phát đoạn này; lỗi được báo khi tới lượt nó.
		const upcoming = next ? synthesize(next) : null;
		upcoming?.catch(() => {});
		const total = chunks.join('').length;
		chunkRange = {
			start: chunks.slice(0, index).join('').length / total,
			size: chunks[index].length / total,
		};
		releaseAudio();
		const player = new Audio(url);
		audio = player;
		player.onloadedmetadata = () => {
			updateAudioProgress(player, requestId);
			startProgressFrame(player, requestId);
		};
		player.ontimeupdate = () => updateAudioProgress(player, requestId);
		player.onended = () => {
			if (audio !== player) return;
			if (upcoming) void playChunks(chunks, index + 1, upcoming, synthesize, requestId);
			else finish();
		};
		player.onerror = () => {
			if (audio === player) fail();
		};
		status = 'playing';
		try {
			await player.play();
			startProgressFrame(player, requestId);
		} catch {
			fail();
		}
	}

	async function play(id: string, text: string): Promise<void> {
		stop();
		const requestId = requestSeq;
		const content = text.trim();
		if (!content) {
			activeId = null;
			error = EMPTY_ERROR;
			return;
		}
		activeId = id;
		status = 'loading';
		progress = 0;
		try {
			const client = await resolveClient();
			const useBrowser = browserSpeechScope() && (await prefersBrowserSpeech(client));
			const backendVoice =
				typeof client.getTtsStatus === 'function' ? await loadTtsStatus(client) : undefined;
			if (useBrowser) {
				if (requestId !== requestSeq) return;
				if (await speakWithBrowser(id, content, requestId)) return;
			}
			const chunks = speechChunks(content);
			const synthesize = (chunk: string) =>
				client.synthesizeSpeech({
					text: chunk,
					...(backendVoice ? { voice: backendVoice } : {}),
				});
			await playChunks(chunks, 0, synthesize(chunks[0]), synthesize, requestId);
		} catch (cause) {
			if (requestId !== requestSeq) return;
			finish();
			error = cause instanceof Error && cause.message ? cause.message : PLAYBACK_ERROR;
		}
	}

	async function toggle(id: string, text: string): Promise<void> {
		if (activeId === id && status !== 'idle') {
			stop();
			return;
		}
		await play(id, text);
	}

	return {
		get activeId() {
			return activeId;
		},
		get status() {
			return status;
		},
		get error() {
			return error;
		},
		get progress() {
			return progress;
		},
		speaking(id?: string) {
			if (status === 'idle') return false;
			return id === undefined ? activeId !== null : activeId === id;
		},
		toggle,
		say: play,
		stop,
	};
}
