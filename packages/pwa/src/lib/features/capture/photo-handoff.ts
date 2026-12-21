export interface CapturedPhoto {
	file: File;
	filename: string;
}

let pending: CapturedPhoto | null = null;

export function stageCapturedPhoto(photo: CapturedPhoto): void {
	pending = photo;
}

export function takeCapturedPhoto(): CapturedPhoto | null {
	const current = pending;
	pending = null;
	return current;
}
