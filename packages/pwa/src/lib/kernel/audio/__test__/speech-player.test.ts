import { afterEach, expect, it, vi } from 'vitest';
import { speechPlayer, unlockSpeechPlayer } from '../speech-player';

afterEach(() => vi.restoreAllMocks());

it('mở khóa đúng trình phát sẽ đọc câu trả lời, chờ tới cú chạm được chấp nhận', async () => {
	const play = vi
		.spyOn(HTMLMediaElement.prototype, 'play')
		.mockRejectedValueOnce(new DOMException('vuốt', 'NotAllowedError'))
		.mockResolvedValue(undefined);
	const stop = unlockSpeechPlayer();
	document.dispatchEvent(new Event('touchend'));
	await Promise.resolve();
	document.dispatchEvent(new Event('click'));
	await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
	expect(play.mock.contexts).toEqual([speechPlayer(), speechPlayer()]);

	// Listener removal runs in the successful play() fulfillment microtask.
	await Promise.resolve();
	document.dispatchEvent(new Event('click'));
	expect(play).toHaveBeenCalledTimes(2);
	stop();
});

it('không chen vào khi đang đọc dở', () => {
	const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	speechPlayer().onended = () => {};
	const stop = unlockSpeechPlayer();
	document.dispatchEvent(new Event('click'));
	expect(play).not.toHaveBeenCalled();
	speechPlayer().onended = null;
	stop();
});
