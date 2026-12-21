import { diagnosisCopy } from './constants';

/**
 * Browser media helpers for the diagnosis flow: open the native file picker for
 * the gallery button without rendering a raw file control in feature markup, and grab
 * a real JPEG frame from the active camera stream.
 */
export const MAX_DIAGNOSIS_IMAGE_BYTES = 5 * 1024 * 1024;

export type DiagnosisImageValidationError =
	'empty' | 'too-large' | 'unsupported-type' | 'mime-mismatch' | 'invalid-content' | 'unreadable';

const ALLOWED_IMAGE_MIME_TYPES: Record<string, true> = {
	'image/jpeg': true,
	'image/png': true,
	'image/webp': true,
};

function normalizeMimeType(mime: string): string {
	const normalized = mime.toLowerCase().split(';')[0]?.trim() ?? '';
	return normalized === 'image/jpg' ? 'image/jpeg' : normalized;
}

function detectImageMime(header: Uint8Array): string | null {
	if (
		header.length >= 8 &&
		header[0] === 0x89 &&
		header[1] === 0x50 &&
		header[2] === 0x4e &&
		header[3] === 0x47 &&
		header[4] === 0x0d &&
		header[5] === 0x0a &&
		header[6] === 0x1a &&
		header[7] === 0x0a
	) {
		return 'image/png';
	}
	if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
		return 'image/jpeg';
	}
	if (
		header.length >= 12 &&
		String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
		String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
	) {
		return 'image/webp';
	}
	return null;
}

/** Validate type/size/magic bytes client-side before uploading a diagnosis photo. */
export async function validateDiagnosisImage(
	blob: Blob | null | undefined,
): Promise<DiagnosisImageValidationError | null> {
	if (!blob || blob.size === 0) return 'empty';
	if (blob.size > MAX_DIAGNOSIS_IMAGE_BYTES) return 'too-large';
	const declared = normalizeMimeType(blob.type);
	if (declared && declared !== 'application/octet-stream' && !ALLOWED_IMAGE_MIME_TYPES[declared]) {
		return 'unsupported-type';
	}
	let header: Uint8Array;
	try {
		header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
	} catch {
		return 'unreadable';
	}
	const detected = detectImageMime(header);
	if (!detected) return 'invalid-content';
	if (declared && declared !== 'application/octet-stream' && declared !== detected) {
		return 'mime-mismatch';
	}
	return null;
}
export function imageValidationMessage(error: DiagnosisImageValidationError): string {
	const copy = diagnosisCopy.uploadError;
	if (error === 'too-large') return copy.tooLarge;
	if (error === 'empty') return copy.empty;
	if (error === 'mime-mismatch') return copy.mimeMismatch;
	if (error === 'unreadable') return copy.unreadable;
	return copy.invalidType;
}

export function pickImageFile(): Promise<File | null> {
	if (typeof document === 'undefined') return Promise.resolve(null);
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/jpeg,image/png,image/webp';
		input.addEventListener('change', () => {
			resolve(input.files?.[0] ?? null);
		});
		input.addEventListener('cancel', () => resolve(null));
		input.click();
	});
}

/** Open the native capture input so mobile browsers launch the camera directly. */
export function pickCapturedImageFile(): Promise<File | null> {
	if (typeof document === 'undefined') return Promise.resolve(null);
	const { promise, resolve } = Promise.withResolvers<File | null>();
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = 'image/jpeg,image/png,image/webp';
	input.setAttribute('capture', 'environment');
	input.addEventListener('change', () => {
		resolve(input.files?.[0] ?? null);
	});
	input.addEventListener('cancel', () => resolve(null));
	input.click();
	return promise;
}

export function previewUrlForBlob(blob: Blob): string {
	if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
		return URL.createObjectURL(blob);
	}
	return '';
}

export function revokePreviewUrl(url: string): void {
	if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
		URL.revokeObjectURL(url);
	}
}

function waitForVideoFrame(video: HTMLVideoElement): Promise<boolean> {
	if (video.videoWidth > 0 && video.videoHeight > 0) return Promise.resolve(true);
	const { promise, resolve } = Promise.withResolvers<boolean>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const done = () => {
		clearTimeout(timer);
		video.removeEventListener('loadedmetadata', done);
		video.removeEventListener('playing', done);
		resolve(video.videoWidth > 0 && video.videoHeight > 0);
	};
	video.addEventListener('loadedmetadata', done);
	video.addEventListener('playing', done);
	timer = setTimeout(done, 1500);
	return promise;
}

/** Capture the current camera frame as a JPEG blob suitable for POST /media-assets. */
export async function captureFrameFromStream(stream: MediaStream): Promise<Blob | null> {
	if (typeof document === 'undefined') return null;
	const video = document.createElement('video');
	video.muted = true;
	video.playsInline = true;
	video.srcObject = stream;
	try {
		await video.play();
	} catch {
		// Autoplay may reject without a user gesture; metadata wait below still applies.
	}
	const hasFrame = await waitForVideoFrame(video);
	if (!hasFrame) {
		video.srcObject = null;
		return null;
	}
	const width = video.videoWidth;
	const height = video.videoHeight;
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) {
		video.srcObject = null;
		return null;
	}
	context.drawImage(video, 0, 0, width, height);
	video.srcObject = null;
	return new Promise((resolve) => {
		canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.92);
	});
}
