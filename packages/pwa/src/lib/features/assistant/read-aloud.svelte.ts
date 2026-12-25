import type { SpeechTtsStatusResponse } from '#lib/kernel/api';
import type { ApiClient } from '#lib/kernel/api/client';
import { vietnameseOr } from '#lib/kernel/api/errors';
import { isPlaybackBlocked, speechPlayer } from '#lib/kernel/audio/speech-player';
import type { VoiceRegion } from '#lib/kernel/settings/app-settings';
import { loadAppSettings } from '#lib/kernel/settings/app-settings';
import { API_BASE_URL } from '$app/env/public';

export type ReadAloudStatus = 'idle' | 'loading' | 'playing';

export interface ReadAloudController {
	readonly activeId: string | null;
	readonly status: ReadAloudStatus;
	readonly error: string;
	speaking(id?: string): boolean;
	toggle(id: string, text: string): Promise<void>;
	/** Start reading a piece of content regardless of whether it is already active. */
	say(id: string, text: string): Promise<void>;
	/**
	 * Đọc bài còn đang được viết: gọi lại với bản dài hơn thì đọc tiếp phần mới,
	 * `done` khi đã đủ. Người dùng đã bấm dừng thì không tự đọc lại.
	 */
	follow(id: string, text: string, done?: boolean): Promise<void>;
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
const BLOCKED_ERROR = 'Điện thoại đang chặn tự phát tiếng. Bạn chạm “Nghe lại” để nghe nhé.';
const EMPTY_ERROR = 'Không có nội dung để đọc.';

const SPEECH_CHUNK_CHARS = 160;
/** Máy đọc cần khoảng 1 giây cho chừng này chữ; dài hơn là phải chờ lâu mới có tiếng. */
const FIRST_CHUNK_CHARS = 80;

/**
 * Tách bài dài thành đoạn theo câu. `first`: đoạn mở đầu thật ngắn để có tiếng sớm,
 * câu mở đầu dài thì ngắt ở dấu phẩy. Số thập phân và ngày tháng không bị cắt.
 */
export function speechChunks(text: string, first = true): string[] {
	if (text.length <= (first ? FIRST_CHUNK_CHARS : SPEECH_CHUNK_CHARS)) return [text];
	const sentences = text.split(/(?<=[.!?;:])\s+|\n+/).filter((sentence) => sentence.trim());
	const chunks: string[] = [];
	if (first && sentences[0]) {
		const [opening, rest] = splitOpening(sentences[0]);
		chunks.push(opening);
		if (rest) sentences[0] = rest;
		else sentences.shift();
	}
	const fixed = chunks.length;
	for (const sentence of sentences) {
		const last = chunks.length - 1;
		if (last >= fixed && chunks[last].length + sentence.length < SPEECH_CHUNK_CHARS) {
			chunks[last] += ` ${sentence}`;
		} else {
			chunks.push(sentence);
		}
	}
	return chunks;
}

/** Ngắt câu mở đầu ở dấu phẩy xa nhất còn trong giới hạn; quá ngắn thì để nguyên. */
function splitOpening(sentence: string): [string, string] {
	if (sentence.length <= FIRST_CHUNK_CHARS) return [sentence, ''];
	const comma = sentence.slice(0, FIRST_CHUNK_CHARS).search(/,\s(?!.*,\s)/s);
	return comma < 20 ? [sentence, ''] : [sentence.slice(0, comma + 1), sentence.slice(comma + 2)];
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
	let audio: HTMLAudioElement | null = null;
	let reading = newReading('', true);
	/** Bài gần nhất được đọc theo kiểu nối dần. */
	let followed = '';
	let requestSeq = 0;
	let ttsStatus: SpeechTtsStatusResponse | null = null;
	let ttsStatusLoaded = false;

	function newReading(content: string, done: boolean) {
		return {
			content,
			/** false khi AI còn viết tiếp. */
			done,
			/** Số ký tự của `content` đã chia thành đoạn. */
			queued: 0,
			chunks: [] as string[],
			/** Địa chỉ tiếng của từng đoạn; đoạn sau được tải sẵn về máy. */
			clips: [] as Array<Promise<string>>,
			current: 0,
			/** Đã đọc hết phần có sẵn, chờ chữ mới. */
			waiting: false,
			/** Giọng của trình duyệt chỉ đọc được khi đã đủ bài. */
			browser: false,
			synthesize: null as ((chunk: string) => ReturnType<ApiClient['synthesizeSpeech']>) | null,
		};
	}

	function releaseAudio(): void {
		if (!audio) return;
		const current = audio;
		audio = null;
		current.onended = null;
		current.onerror = null;
		current.pause();
		discard(current.src);
	}

	function discard(url: string): void {
		if (url.startsWith('blob:')) URL.revokeObjectURL(url);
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
		for (const unplayed of reading.clips.slice(reading.current))
			void unplayed.then(discard, () => {});
		stopBrowserSpeech();
		activeId = null;
		status = 'idle';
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

	function clip(index: number): Promise<string> | undefined {
		const chunk = reading.chunks[index];
		const { synthesize } = reading;
		if (!chunk || !synthesize) return undefined;
		if (!reading.clips[index]) {
			// Máy đọc bận hay rớt mạng thoáng qua thì thử lại một lần, đừng im cả bài.
			const spoken = synthesize(chunk).catch(() => synthesize(chunk));
			const url = spoken.then((result) => resolveSpeechAudioUrl(result.audio.url));
			reading.clips[index] = index === 0 ? url : url.then(download);
			// Lỗi của đoạn tải sẵn được báo khi tới lượt nó.
			reading.clips[index].catch(() => {});
		}
		return reading.clips[index];
	}

	/** Tải hẳn đoạn kế về máy để nối tiếp không hụt; không tải được thì phát thẳng từ mạng. */
	async function download(url: string): Promise<string> {
		try {
			const response = await fetch(url);
			return response.ok ? URL.createObjectURL(await response.blob()) : url;
		} catch {
			return url;
		}
	}

	/** Chia phần chữ mới thành đoạn rồi đọc tiếp nếu đang chờ. */
	function queueNewText(): void {
		// Bỏ dấu câu nối giữa phần đã đọc và phần mới.
		const fresh = reading.content.slice(reading.queued).replace(/^[\s.]+/, '');
		reading.queued = reading.content.length;
		if (fresh) {
			reading.chunks.push(...speechChunks(fresh, reading.chunks.length === 0));
		}
		if (reading.waiting && reading.current < reading.chunks.length) {
			reading.waiting = false;
			void playChunk(reading.current, requestSeq);
		} else if (status === 'playing') {
			void clip(reading.current + 1);
		}
	}

	/** Phát từ đoạn `index`; trả về khi đoạn đó bắt đầu phát, các đoạn sau tự nối tiếp. */
	async function playChunk(index: number, requestId: number): Promise<void> {
		const fail = (cause?: unknown): void => {
			if (requestId !== requestSeq) return;
			finish();
			// Chưa đọc được chữ nào thì bản đầy đủ tới sau được đọc lại từ đầu.
			if (index === 0) followed = '';
			error = isPlaybackBlocked(cause)
				? BLOCKED_ERROR
				: vietnameseOr(cause instanceof Error && cause.message, PLAYBACK_ERROR);
		};
		reading.current = index;
		const synthesis = clip(index);
		if (!synthesis) return;
		let url: string;
		try {
			url = await synthesis;
		} catch (cause) {
			fail(cause);
			return;
		}
		if (requestId !== requestSeq) return;
		// Tải sẵn đoạn kế trong lúc phát đoạn này.
		void clip(index + 1);
		releaseAudio();
		const player = speechPlayer();
		audio = player;
		player.onended = () => {
			if (requestId !== requestSeq) return;
			if (index + 1 < reading.chunks.length) void playChunk(index + 1, requestId);
			else if (reading.done) finish();
			else {
				reading.current = index + 1;
				reading.waiting = true;
				status = 'loading';
			}
		};
		player.onerror = () => {
			if (requestId === requestSeq) fail();
		};
		player.src = url;
		status = 'playing';
		try {
			await player.play();
		} catch (cause) {
			fail(isPlaybackBlocked(cause) ? cause : undefined);
		}
	}

	async function start(id: string, text: string, done: boolean): Promise<void> {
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
		reading = newReading(content, done);
		try {
			const client = await resolveClient();
			const useBrowser = browserSpeechScope() && (await prefersBrowserSpeech(client));
			const backendVoice =
				typeof client.getTtsStatus === 'function' ? await loadTtsStatus(client) : undefined;
			if (requestId !== requestSeq) return;
			if (useBrowser) {
				if (!reading.done) {
					reading.browser = true;
					return;
				}
				if (await speakWithBrowser(id, reading.content, requestId)) return;
				if (requestId !== requestSeq) return;
			}
			reading.synthesize = (chunk) =>
				client.synthesizeSpeech({
					text: chunk,
					...(backendVoice ? { voice: backendVoice } : {}),
				});
			queueNewText();
			await playChunk(0, requestId);
		} catch (cause) {
			if (requestId !== requestSeq) return;
			finish();
			error = vietnameseOr(cause instanceof Error && cause.message, PLAYBACK_ERROR);
		}
	}

	function say(id: string, text: string): Promise<void> {
		return start(id, text, true);
	}

	async function follow(id: string, text: string, done = false): Promise<void> {
		const content = text.trim();
		if (!content) return;
		if (followed !== id) {
			followed = id;
			return start(id, content, done);
		}
		if (activeId !== id) return;
		// Câu trả lời bị thay hẳn (không qua được kiểm tra cuối): đọc bản mới.
		if (!content.startsWith(reading.content)) return start(id, content, done);
		reading.content = content;
		reading.done = done;
		if (reading.browser) return done ? start(id, content, true) : undefined;
		if (!reading.synthesize) return;
		queueNewText();
		if (reading.waiting && done) finish();
	}

	async function toggle(id: string, text: string): Promise<void> {
		if (activeId === id && status !== 'idle') {
			stop();
			return;
		}
		await say(id, text);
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
		speaking(id?: string) {
			if (status === 'idle') return false;
			return id === undefined ? activeId !== null : activeId === id;
		},
		toggle,
		say,
		follow,
		stop,
	};
}
