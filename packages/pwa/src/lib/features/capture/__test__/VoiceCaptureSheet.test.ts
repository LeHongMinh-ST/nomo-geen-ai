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
});
