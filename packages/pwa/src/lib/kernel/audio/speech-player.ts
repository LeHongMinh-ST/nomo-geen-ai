/** 10 ms im lặng. */
const SILENCE =
	'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

let player: HTMLAudioElement | undefined;

/**
 * Trình phát dùng chung cho mọi giọng đọc. iPhone chỉ cho tự phát trên đúng thẻ
 * audio đã từng phát trong một cú chạm, nên không tạo thẻ mới cho từng đoạn.
 */
export function speechPlayer(): HTMLAudioElement {
	player ??= new Audio();
	return player;
}

/** Mở khóa trình phát ở cú chạm đầu tiên, để câu trả lời vài giây sau tự đọc được. */
export function unlockSpeechPlayer(): () => void {
	const events = ['touchend', 'click', 'keydown'] as const;
	const remove = (): void => {
		for (const event of events) document.removeEventListener(event, unlock, true);
	};
	const unlock = (): void => {
		const audio = speechPlayer();
		// Đang đọc dở thì trình phát đã mở khóa rồi, không chen vào.
		if (audio.onended) {
			remove();
			return;
		}
		audio.src = SILENCE;
		void audio.play().then(remove, (cause: unknown) => {
			// Vuốt màn hình không được tính là chạm: chờ cú chạm sau.
			if (!isPlaybackBlocked(cause)) remove();
		});
	};
	for (const event of events) document.addEventListener(event, unlock, true);
	return remove;
}

export function isPlaybackBlocked(cause: unknown): boolean {
	return cause instanceof DOMException && cause.name === 'NotAllowedError';
}
