import { describe, expect, it, vi } from 'vitest';
import {
	captureFrameFromStream,
	MAX_DIAGNOSIS_IMAGE_BYTES,
	validateDiagnosisImage,
} from '../media';

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const WEBP_HEADER = new Uint8Array([
	0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

function blobOf(bytes: Uint8Array, type: string): Blob {
	return new Blob([new Uint8Array(bytes)], { type });
}

describe('validateDiagnosisImage', () => {
	it('accepts JPEG, PNG and WebP magic bytes with matching or empty declared MIME', async () => {
		await expect(validateDiagnosisImage(blobOf(PNG_HEADER, 'image/png'))).resolves.toBeNull();
		await expect(validateDiagnosisImage(blobOf(JPEG_HEADER, 'image/jpeg'))).resolves.toBeNull();
		await expect(validateDiagnosisImage(blobOf(WEBP_HEADER, 'image/webp'))).resolves.toBeNull();
		await expect(validateDiagnosisImage(blobOf(PNG_HEADER, ''))).resolves.toBeNull();
		await expect(
			validateDiagnosisImage(blobOf(JPEG_HEADER, 'application/octet-stream')),
		).resolves.toBeNull();
	});

	it('returns null when the camera stream never produces video dimensions', async () => {
		vi.useFakeTimers();
		const originalCreateElement = document.createElement.bind(document);
		const video = {
			muted: false,
			playsInline: false,
			srcObject: null as MediaStream | null,
			videoWidth: 0,
			videoHeight: 0,
			play: vi.fn().mockResolvedValue(undefined),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		};
		const createElementSpy = vi
			.spyOn(document, 'createElement')
			.mockImplementation((tagName, options) => {
				if (tagName === 'video') return video as unknown as HTMLElement;
				return originalCreateElement(tagName, options);
			});
		try {
			const promise = captureFrameFromStream({} as MediaStream);
			await vi.advanceTimersByTimeAsync(1500);
			await expect(promise).resolves.toBeNull();
			expect(video.srcObject).toBeNull();
		} finally {
			createElementSpy.mockRestore();
			vi.useRealTimers();
		}
	});

	it('rejects empty, oversized, unsupported, mismatched and corrupt files', async () => {
		await expect(validateDiagnosisImage(null)).resolves.toBe('empty');
		await expect(validateDiagnosisImage(blobOf(new Uint8Array(0), 'image/png'))).resolves.toBe(
			'empty',
		);
		await expect(
			validateDiagnosisImage(blobOf(new Uint8Array(MAX_DIAGNOSIS_IMAGE_BYTES + 1), 'image/png')),
		).resolves.toBe('too-large');
		await expect(validateDiagnosisImage(blobOf(PNG_HEADER, 'image/gif'))).resolves.toBe(
			'unsupported-type',
		);
		await expect(validateDiagnosisImage(blobOf(JPEG_HEADER, 'image/png'))).resolves.toBe(
			'mime-mismatch',
		);
		await expect(
			validateDiagnosisImage(blobOf(new Uint8Array([1, 2, 3, 4]), 'image/png')),
		).resolves.toBe('invalid-content');
	});
});
