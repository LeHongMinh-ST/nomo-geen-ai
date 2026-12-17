import type { MediaPurpose } from '@prisma/client';
import {
  badRequest,
  unprocessable,
} from '../../../shared/errors/domain-error.js';

const IMAGE_MIMES: Record<string, true> = {
  'image/jpeg': true,
  'image/png': true,
  'image/webp': true,
};
const AUDIO_MIMES: Record<string, true> = {
  'audio/webm': true,
  'audio/wav': true,
  'audio/x-wav': true,
  'audio/mpeg': true,
  'audio/mp4': true,
  'audio/ogg': true,
};

export function isImagePurpose(purpose: MediaPurpose): boolean {
  return purpose === 'DIAGNOSIS_PHOTO' || purpose === 'NEWS_COVER';
}

export function detectImageMime(data: Buffer): string | null {
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString('ascii') === 'RIFF' &&
    data.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateMediaUpload(input: {
  purpose: MediaPurpose;
  mime: string;
  data: Buffer;
}): { mime: string; extension: string } {
  if (input.data.length === 0) {
    throw badRequest('MEDIA_EMPTY', 'Tệp tải lên rỗng.');
  }
  if (isImagePurpose(input.purpose)) {
    const detected = detectImageMime(input.data);
    if (!detected || !IMAGE_MIMES[detected]) {
      throw unprocessable(
        'MEDIA_UNSUPPORTED_IMAGE',
        'Ảnh phải là JPEG, PNG hoặc WebP hợp lệ.',
      );
    }
    if (
      input.mime &&
      input.mime !== 'application/octet-stream' &&
      !input.mime.startsWith('image/')
    ) {
      throw unprocessable(
        'MEDIA_MIME_MISMATCH',
        'Định dạng khai báo không khớp nội dung ảnh.',
      );
    }
    return { mime: detected, extension: detected.split('/')[1] ?? 'bin' };
  }

  const mime = input.mime.toLowerCase().split(';')[0]?.trim() ?? '';
  if (!AUDIO_MIMES[mime]) {
    throw unprocessable(
      'MEDIA_UNSUPPORTED_AUDIO',
      'Âm thanh phải là WebM, WAV, MP3, MP4 hoặc OGG hợp lệ.',
    );
  }
  return {
    mime,
    extension:
      mime === 'audio/webm'
        ? 'webm'
        : mime === 'audio/wav' || mime === 'audio/x-wav'
          ? 'wav'
          : mime === 'audio/mpeg'
            ? 'mp3'
            : mime === 'audio/ogg'
              ? 'ogg'
              : 'm4a',
  };
}
