import { render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CaptureScreen from '../components/CaptureScreen.svelte';

function fakeStream() {
	const track = { stop: vi.fn(), addEventListener: vi.fn() };
	return {
		track,
		stream: {
			getTracks: () => [track],
			getVideoTracks: () => [track],
		} as unknown as MediaStream,
	};
}

function setMediaDevices(
	getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
): void {
	Object.defineProperty(navigator, 'mediaDevices', {
		configurable: true,
		value: { getUserMedia },
	});
}

describe('CaptureScreen camera', () => {
	beforeEach(() => {
		vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: undefined,
		});
		Object.defineProperty(navigator, 'permissions', {
			configurable: true,
			value: undefined,
		});
	});

	it('thử lại bằng ràng buộc camera tối giản khi facingMode không dùng được', async () => {
		const { stream } = fakeStream();
		const getUserMedia = vi
			.fn()
			.mockRejectedValueOnce(new DOMException('constraints', 'OverconstrainedError'))
			.mockResolvedValueOnce(stream);
		setMediaDevices(getUserMedia);

		const { container } = render(CaptureScreen);
		await vi.waitFor(() => expect(container.querySelector('video')).toBeTruthy());

		expect(getUserMedia).toHaveBeenNthCalledWith(1, {
			video: { facingMode: { ideal: 'environment' } },
			audio: false,
		});
		expect(getUserMedia).toHaveBeenNthCalledWith(2, { video: true, audio: false });
	});

	it('tự mở lại camera khi quyền camera được cấp sau lần từ chối đầu', async () => {
		const { stream } = fakeStream();
		const getUserMedia = vi
			.fn()
			.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
			.mockResolvedValueOnce(stream);
		setMediaDevices(getUserMedia);

		let onChange: (() => void) | undefined;
		const status = {
			state: 'denied',
			addEventListener: (_type: string, listener: () => void) => {
				onChange = listener;
			},
			removeEventListener: vi.fn(),
		};
		Object.defineProperty(navigator, 'permissions', {
			configurable: true,
			value: { query: vi.fn().mockResolvedValue(status) },
		});

		const { findByText, container } = render(CaptureScreen);
		expect(await findByText(/Chưa được cấp quyền camera/)).toBeTruthy();
		expect(container.querySelector('video')).toBeNull();

		status.state = 'granted';
		onChange?.();
		await vi.waitFor(() => expect(container.querySelector('video')).toBeTruthy());
		expect(getUserMedia).toHaveBeenCalledTimes(2);
	});
});
