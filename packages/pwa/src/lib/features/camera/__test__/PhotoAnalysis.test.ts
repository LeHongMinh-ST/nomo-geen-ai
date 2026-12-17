import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ImageQualityHint from '../components/ImageQualityHint.svelte';
import PhotoAnalysisProgress from '../components/PhotoAnalysisProgress.svelte';

describe('ImageQualityHint', () => {
	it('hiển thị ảnh mờ/tối/xa và cho chụp lại hoặc vẫn dùng ảnh', async () => {
		const onRetake = vi.fn();
		const onConfirm = vi.fn();
		const { getByRole, getByText } = render(ImageQualityHint, {
			props: {
				previewUrl: 'data:image/png;base64,AA',
				issues: ['blurry', 'dark', 'far'],
				onRetake,
				onConfirm,
			},
		});

		expect(getByText('Ảnh bị mờ')).toBeTruthy();
		expect(getByText('Ảnh quá tối')).toBeTruthy();
		expect(getByText('Ảnh chụp quá xa')).toBeTruthy();
		expect(getByText(/Chụp lại cách 15–20 cm/)).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Chụp lại' }));
		expect(onRetake).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Dùng ảnh này' }));
		expect(onConfirm).toHaveBeenCalledOnce();
	});

	it('ảnh đạt yêu cầu dùng CTA chính Dùng ảnh này', async () => {
		const onConfirm = vi.fn();
		const { getByRole, getAllByText } = render(ImageQualityHint, {
			props: {
				previewUrl: 'data:image/png;base64,AA',
				issues: [],
				onRetake: vi.fn(),
				onConfirm,
			},
		});

		expect(getAllByText('Ảnh đạt yêu cầu').length).toBeGreaterThan(0);
		await fireEvent.click(getByRole('button', { name: 'Dùng ảnh này' }));
		expect(onConfirm).toHaveBeenCalledOnce();
	});

	it('có trạng thái đang kiểm tra, lỗi và chưa có ảnh', async () => {
		const { getByText, getByRole, queryByRole, rerender } = render(ImageQualityHint, {
			props: { checking: true },
		});
		expect(getByText('Đang kiểm tra chất lượng ảnh…')).toBeTruthy();
		expect(queryByRole('button')).toBeNull();

		const onRetake = vi.fn();
		await rerender({ checking: false, error: 'Ảnh hỏng', onRetake });
		expect(getByText('Không kiểm tra được ảnh')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetake).toHaveBeenCalledOnce();

		const onGallery = vi.fn();
		await rerender({ checking: false, error: undefined, onRetake: undefined, onGallery });
		expect(getByText('Chưa có ảnh')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Chọn ảnh' }));
		expect(onGallery).toHaveBeenCalledOnce();
	});
});

describe('PhotoAnalysisProgress', () => {
	it('hiển thị scanline, các bước phân tích và cho hủy', async () => {
		const onCancel = vi.fn();
		const { getByText, getByRole, container } = render(PhotoAnalysisProgress, {
			props: { activeStep: 1, onCancel },
		});

		expect(getByText('Nhận diện cây')).toBeTruthy();
		expect(getByText('Phân tích triệu chứng')).toBeTruthy();
		expect(getByText('Đối chiếu dữ liệu bệnh')).toBeTruthy();
		expect(container.querySelector('.scanline')).toBeTruthy();
		expect(getByRole('progressbar', { name: 'Tiến độ phân tích' })).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Hủy phân tích' }));
		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('lỗi mạng hoặc offline cho lưu hàng đợi và thử lại', async () => {
		const onQueueOffline = vi.fn();
		const onRetry = vi.fn();
		const { getByText, getByRole, rerender } = render(PhotoAnalysisProgress, {
			props: { offline: true, onQueueOffline, onRetry },
		});
		expect(getByText('Chưa có mạng')).toBeTruthy();
		await fireEvent.click(getByRole('button', { name: 'Lưu vào hàng đợi' }));
		expect(onQueueOffline).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();

		await rerender({
			offline: false,
			error: 'Mất kết nối khi gửi ảnh',
			onQueueOffline,
			onRetry,
		});
		expect(getByText('Mất kết nối khi phân tích')).toBeTruthy();
		expect(getByText('Mất kết nối khi gửi ảnh')).toBeTruthy();
	});

	it('đã lưu hàng đợi có trạng thái thành công và hoàn tác', async () => {
		const onUndoQueue = vi.fn();
		const { getByText, getByRole, container } = render(PhotoAnalysisProgress, {
			props: { queued: true, onUndoQueue },
		});
		expect(getByText('Đã lưu vào hàng đợi')).toBeTruthy();
		expect(container.querySelector('.scanline')).toBeNull();
		await fireEvent.click(getByRole('button', { name: 'Hoàn tác' }));
		expect(onUndoQueue).toHaveBeenCalledOnce();
	});
});
