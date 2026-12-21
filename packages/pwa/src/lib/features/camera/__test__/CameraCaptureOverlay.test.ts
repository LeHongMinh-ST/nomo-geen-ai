import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import CameraCaptureOverlay from '../components/CameraCaptureOverlay.svelte';

describe('CameraCaptureOverlay', () => {
	it('chế độ chẩn đoán có khung lá/thân/quả, nút chụp 84px, flash và thư viện', async () => {
		const onCapture = vi.fn();
		const onGallery = vi.fn();
		const onToggleFlash = vi.fn();
		const onPlantPartChange = vi.fn();
		const { getByRole, getByText } = render(CameraCaptureOverlay, {
			props: {
				mode: 'diagnosis',
				permission: 'ready',
				onCapture,
				onGallery,
				onToggleFlash,
				onPlantPartChange,
			},
		});

		expect(getByText('Chụp ảnh chẩn đoán')).toBeTruthy();
		const capture = getByRole('button', { name: 'Chụp ảnh' });
		expect(capture.className).toContain('size-[84px]');
		expect(capture.hasAttribute('disabled')).toBe(false);
		expect(getByRole('button', { name: 'Lá' })).toBeTruthy();
		expect(getByRole('button', { name: 'Thân' })).toBeTruthy();
		expect(getByRole('button', { name: 'Quả' })).toBeTruthy();

		await fireEvent.click(capture);
		expect(onCapture).toHaveBeenCalledOnce();

		await fireEvent.click(getByRole('button', { name: 'Chọn ảnh từ thư viện' }));
		expect(onGallery).toHaveBeenCalledOnce();

		await fireEvent.click(getByRole('button', { name: 'Bật đèn flash' }));
		expect(onToggleFlash).toHaveBeenCalledWith(true);
		expect(getByRole('button', { name: 'Tắt đèn flash' })).toBeTruthy();

		await fireEvent.click(getByRole('button', { name: 'Quả' }));
		expect(onPlantPartChange).toHaveBeenCalledWith('fruit');
	});

	it('hiển thị copy và guide parts theo field được truyền vào', async () => {
		const onPlantPartChange = vi.fn();
		const { getByText, getByRole, queryByRole } = render(CameraCaptureOverlay, {
			props: {
				mode: 'diagnosis',
				permission: 'ready',
				title: 'Chụp ảnh vật nuôi',
				hint: 'Chụp toàn thân con vật hoặc vùng da, lông khác thường, đủ sáng và giữ chắc tay.',
				parts: [
					{ id: 'body', label: 'Toàn thân' },
					{ id: 'skin', label: 'Da/lông' },
					{ id: 'lesion', label: 'Vùng bất thường' },
				],
				onPlantPartChange,
			},
		});

		expect(getByText('Chụp ảnh vật nuôi')).toBeTruthy();
		expect(
			getByText('Chụp toàn thân con vật hoặc vùng da, lông khác thường, đủ sáng và giữ chắc tay.'),
		).toBeTruthy();
		expect(getByRole('button', { name: 'Toàn thân' })).toBeTruthy();
		expect(getByRole('button', { name: 'Da/lông' })).toBeTruthy();
		expect(getByRole('button', { name: 'Vùng bất thường' })).toBeTruthy();
		expect(queryByRole('button', { name: 'Lá' })).toBeNull();
		expect(queryByRole('button', { name: 'Thân' })).toBeNull();
		expect(queryByRole('button', { name: 'Quả' })).toBeNull();

		await fireEvent.click(getByRole('button', { name: 'Da/lông' }));
		expect(onPlantPartChange).toHaveBeenCalledWith('skin');
	});

	it('chế độ đọc nhãn hiển thị 3 vùng chữ và trạng thái nhận diện vùng', async () => {
		const { getByText, rerender } = render(CameraCaptureOverlay, {
			props: { mode: 'label', detectedRegions: 3 },
		});

		expect(getByText('Chụp nhãn vật tư')).toBeTruthy();
		expect(getByText('Hoạt chất')).toBeTruthy();
		expect(getByText('Liều dùng')).toBeTruthy();
		expect(getByText('Cách ly')).toBeTruthy();
		expect(getByText('Đã thấy 3 vùng chữ · giữ yên máy')).toBeTruthy();

		await rerender({ mode: 'label', detectedRegions: 2 });
		expect(getByText('Đã thấy 2/3 vùng chữ')).toBeTruthy();
	});

	it('quyền camera bị từ chối hoặc lỗi có thử lại, vẫn chọn được thư viện', async () => {
		const onRetry = vi.fn();
		const onGallery = vi.fn();
		const { getByRole, getByText, rerender } = render(CameraCaptureOverlay, {
			props: { permission: 'denied', onRetry, onGallery },
		});

		expect(getByText('Chưa được cấp quyền camera')).toBeTruthy();
		expect(getByRole('button', { name: 'Chụp ảnh' }).hasAttribute('disabled')).toBe(true);
		await fireEvent.click(getByRole('button', { name: 'Thử lại' }));
		expect(onRetry).toHaveBeenCalledOnce();
		await fireEvent.click(getByRole('button', { name: 'Chọn ảnh từ thư viện' }));
		expect(onGallery).toHaveBeenCalledOnce();

		await rerender({
			permission: 'error',
			errorMessage: 'Thiết bị không có camera',
			onRetry,
			onGallery,
		});
		expect(getByText('Không mở được camera')).toBeTruthy();
		expect(getByText('Thiết bị không có camera')).toBeTruthy();
	});

	it('trạng thái đang mở camera khóa nút chụp; idle có nút bật camera; disabled khóa điều khiển', async () => {
		const onRequestPermission = vi.fn();
		const { getByRole, getByText, rerender } = render(CameraCaptureOverlay, {
			props: { permission: 'requesting' },
		});
		expect(getByText('Đang mở camera…')).toBeTruthy();
		expect(getByRole('button', { name: 'Chụp ảnh' }).hasAttribute('disabled')).toBe(true);

		await rerender({ permission: 'idle', onRequestPermission });
		await fireEvent.click(getByRole('button', { name: 'Bật camera' }));
		expect(onRequestPermission).toHaveBeenCalledOnce();

		await rerender({ permission: 'ready', disabled: true, onRequestPermission });
		expect(getByRole('button', { name: 'Chụp ảnh' }).hasAttribute('disabled')).toBe(true);
		expect(getByRole('button', { name: 'Chọn ảnh từ thư viện' }).hasAttribute('disabled')).toBe(
			true,
		);
	});
});
