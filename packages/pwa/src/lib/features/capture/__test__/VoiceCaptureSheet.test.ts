import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import VoiceCaptureSheet from '../components/VoiceCaptureSheet.svelte';

describe('VoiceCaptureSheet', () => {
	it('mở sheet, chuyển sang gõ tay và gửi nội dung', async () => {
		const onSubmitText = vi.fn();
		const { getByRole, getByLabelText } = render(VoiceCaptureSheet, {
			props: { open: true, contextLabel: 'Vườn nhà cô Lan', onSubmitText },
		});

		expect(getByRole('heading', { name: 'Nói để ghi' })).toBeTruthy();
		expect(getByRole('button', { name: 'Bắt đầu ghi âm' })).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Gõ tay' }));
		const input = getByLabelText('Nhập nội dung');
		await fireEvent.input(input, { target: { value: 'Hôm nay tôi trồng 1 luống rau cải' } });
		await fireEvent.click(getByRole('button', { name: 'Gửi nội dung' }));

		expect(onSubmitText).toHaveBeenCalledWith('Hôm nay tôi trồng 1 luống rau cải');
	});

	it('hiển thị lỗi khi không có quyền mic và cho phép thử lại', async () => {
		class FakeMediaRecorder {
			state = 'inactive';
			ondataavailable: ((event: BlobEvent) => void) | null = null;
			onstop: (() => void) | null = null;
			mimeType = 'audio/webm';
			start() {
				this.state = 'recording';
			}
			stop() {
				this.state = 'inactive';
				this.onstop?.();
			}
		}
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		const getUserMedia = vi.fn().mockRejectedValue(new DOMException('Từ chối', 'NotAllowedError'));
		Object.defineProperty(navigator, 'mediaDevices', {
			value: { getUserMedia },
			configurable: true,
		});
		const { getByRole, findByText } = render(VoiceCaptureSheet, {
			props: { open: true, onSubmitText: vi.fn() },
		});

		await fireEvent.click(getByRole('button', { name: 'Bắt đầu ghi âm' }));
		expect(await findByText('Chưa ghi được')).toBeTruthy();
		expect(await findByText(/Chưa được cấp quyền mic/)).toBeTruthy();
		expect(getByRole('button', { name: 'Thử lại' })).toBeTruthy();
	});

	it('ghi âm, nghe lại trước khi gửi và chỉ phát onRecorded khi bấm Gửi', async () => {
		class FakeMediaRecorder {
			state = 'inactive';
			ondataavailable: ((event: BlobEvent) => void) | null = null;
			onstop: (() => void) | null = null;
			mimeType = 'audio/webm';
			start() {
				this.state = 'recording';
			}
			stop() {
				this.state = 'inactive';
				this.onstop?.();
			}
		}
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		const stopTrack = vi.fn();
		const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
		Object.defineProperty(navigator, 'mediaDevices', {
			value: { getUserMedia },
			configurable: true,
		});
		const onRecorded = vi.fn();
		const { getByRole, findByRole } = render(VoiceCaptureSheet, {
			props: { open: true, onRecorded },
		});

		await fireEvent.click(getByRole('button', { name: 'Bắt đầu ghi âm' }));
		const stopButton = await findByRole('button', { name: 'Dừng ghi âm' });
		expect(getByRole('status', { name: 'Đang ghi âm' })).toBeTruthy();
		await fireEvent.click(stopButton);

		expect(await findByRole('button', { name: 'Gửi' })).toBeTruthy();
		expect(onRecorded).not.toHaveBeenCalled();
		await fireEvent.click(getByRole('button', { name: 'Gửi' }));
		expect(onRecorded).toHaveBeenCalledOnce();
		expect(onRecorded.mock.calls[0][0]).toBeInstanceOf(Blob);
		expect(stopTrack).toHaveBeenCalled();
	});

	it('đóng bằng overlay sẽ xóa lỗi, ô gõ tay và nội dung cũ trước lần mở sau', async () => {
		class FakeMediaRecorder {
			state = 'inactive';
			ondataavailable: ((event: BlobEvent) => void) | null = null;
			onstop: (() => void) | null = null;
			mimeType = 'audio/webm';
			start() {
				this.state = 'recording';
			}
			stop() {
				this.state = 'inactive';
				this.onstop?.();
			}
		}
		vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
		const getUserMedia = vi.fn().mockRejectedValue(new DOMException('Từ chối', 'NotAllowedError'));
		Object.defineProperty(navigator, 'mediaDevices', {
			value: { getUserMedia },
			configurable: true,
		});
		const onSubmitText = vi.fn();
		const { getByRole, getByLabelText, queryByText, queryByLabelText, findByText, rerender } =
			render(VoiceCaptureSheet, { props: { open: true, onSubmitText } });

		await fireEvent.click(getByRole('button', { name: 'Bắt đầu ghi âm' }));
		expect(await findByText('Chưa ghi được')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Gõ tay' }));
		await fireEvent.input(getByLabelText('Nhập nội dung'), {
			target: { value: 'Nội dung cũ chưa gửi' },
		});

		await rerender({ open: false, onSubmitText });
		await rerender({ open: true, onSubmitText });

		expect(queryByText('Chưa ghi được')).toBeNull();
		expect(queryByText(/Chưa được cấp quyền mic/)).toBeNull();
		expect(queryByLabelText('Nhập nội dung')).toBeNull();
		expect(getByRole('button', { name: 'Gõ tay' })).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Gõ tay' }));
		expect((getByLabelText('Nhập nội dung') as HTMLInputElement).value).toBe('');
		expect(getByRole('button', { name: 'Gửi nội dung' }).hasAttribute('disabled')).toBe(true);
	});

	it('hiển thị trạng thái offline, không tự lưu giọng nói', () => {
		const { getByText } = render(VoiceCaptureSheet, {
			props: { open: true, offline: true },
		});

		expect(getByText('Chưa có mạng')).toBeTruthy();
		expect(getByText(/Không tự lưu khi chưa xác nhận/)).toBeTruthy();
	});
});
