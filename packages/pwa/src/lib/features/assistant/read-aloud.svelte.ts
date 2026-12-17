import type { ApiClient } from '#lib/kernel/api/client';
import { API_BASE_URL } from '$app/env/public';

export type ReadAloudStatus = 'idle' | 'loading' | 'playing';

export interface ReadAloudController {
	readonly activeId: string | null;
	readonly status: ReadAloudStatus;
	readonly error: string;
	speaking(id?: string): boolean;
	toggle(id: string, text: string): Promise<void>;
	stop(): void;
}

const PLAYBACK_ERROR = 'Chưa phát được âm thanh đọc câu trả lời. Vui lòng thử lại.';
const EMPTY_ERROR = 'Không có nội dung để đọc.';

/** Resolve the signed media URL returned by `/speech/tts` against the API origin. */
export function resolveSpeechAudioUrl(url: string, baseUrl = API_BASE_URL): string {
	const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
	const base = new URL(baseUrl, origin);
	return new URL(url, base.origin).toString();
}

/**
 * Shared read-aloud state for Advisory answers: calls POST /speech/tts with the
 * signed-in client, plays the returned audio, cancels stale requests, and maps
 * synthesis/playback failures to one visible error message.
 */
export function createReadAloud(
	resolveClient: () => ApiClient | Promise<ApiClient>,
): ReadAloudController {
	let activeId = $state<string | null>(null);
	let status = $state<ReadAloudStatus>('idle');
	let error = $state('');
	let audio: HTMLAudioElement | null = null;
	let requestSeq = 0;

	function releaseAudio(): void {
		if (!audio) return;
		const current = audio;
		audio = null;
		current.onended = null;
		current.onerror = null;
		current.pause();
	}

	function finish(): void {
		releaseAudio();
		activeId = null;
		status = 'idle';
	}

	function stop(): void {
		requestSeq += 1;
		finish();
		error = '';
	}

	async function toggle(id: string, text: string): Promise<void> {
		if (activeId === id && status !== 'idle') {
			stop();
			return;
		}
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
		try {
			const client = await resolveClient();
			const result = await client.synthesizeSpeech({ text: content });
			if (requestId !== requestSeq) return;
			const player = new Audio(resolveSpeechAudioUrl(result.audio.url));
			audio = player;
			player.onended = () => {
				if (audio !== player) return;
				finish();
			};
			player.onerror = () => {
				if (audio !== player) return;
				finish();
				error = PLAYBACK_ERROR;
			};
			status = 'playing';
			try {
				await player.play();
			} catch {
				if (requestId !== requestSeq) return;
				finish();
				error = PLAYBACK_ERROR;
			}
		} catch (cause) {
			if (requestId !== requestSeq) return;
			finish();
			error = cause instanceof Error && cause.message ? cause.message : PLAYBACK_ERROR;
		}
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
		stop,
	};
}
