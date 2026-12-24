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

export function detectAudioMime(data: Buffer): string | null {
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString('ascii') === 'RIFF' &&
    data.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'audio/wav';
  }
  if (
    data.length >= 4 &&
    data[0] === 0x1a &&
    data[1] === 0x45 &&
    data[2] === 0xdf &&
    data[3] === 0xa3
  ) {
    return 'audio/webm';
  }
  if (data.length >= 4 && data.subarray(0, 4).toString('ascii') === 'OggS') {
    return 'audio/ogg';
  }
  if (
    (data.length >= 3 && data.subarray(0, 3).toString('ascii') === 'ID3') ||
    (data.length >= 2 && data[0] === 0xff && (data[1] ?? 0) >= 0xe0)
  ) {
    return 'audio/mpeg';
  }
  if (data.length >= 12 && data.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'audio/mp4';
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
  const declared = input.mime.toLowerCase().split(';')[0]?.trim() ?? '';
  if (isImagePurpose(input.purpose)) {
    const detected = detectImageMime(input.data);
    if (!detected || !IMAGE_MIMES[detected]) {
      throw unprocessable(
        'MEDIA_UNSUPPORTED_IMAGE',
        'Ảnh phải là JPEG, PNG hoặc WebP hợp lệ.',
      );
    }
    if (
      declared &&
      declared !== 'application/octet-stream' &&
      (declared === 'image/jpg' ? 'image/jpeg' : declared) !== detected
    ) {
      throw unprocessable(
        'MEDIA_MIME_MISMATCH',
        'Định dạng khai báo không khớp nội dung ảnh.',
      );
    }
    return { mime: detected, extension: detected.split('/')[1] ?? 'bin' };
  }

  if (!AUDIO_MIMES[declared]) {
    throw unprocessable(
      'MEDIA_UNSUPPORTED_AUDIO',
      'Âm thanh phải là WebM, WAV, MP3, MP4 hoặc OGG hợp lệ.',
    );
  }
  const detected = detectAudioMime(input.data);
  if (!detected) {
    throw unprocessable(
      'MEDIA_UNSUPPORTED_AUDIO',
      'Nội dung tệp không phải âm thanh hợp lệ.',
    );
  }
  if ((declared === 'audio/x-wav' ? 'audio/wav' : declared) !== detected) {
    throw unprocessable(
      'MEDIA_MIME_MISMATCH',
      'Định dạng khai báo không khớp nội dung âm thanh.',
    );
  }
  return {
    mime: detected,
    extension:
      detected === 'audio/webm'
        ? 'webm'
        : detected === 'audio/wav'
          ? 'wav'
          : detected === 'audio/mpeg'
            ? 'mp3'
            : detected === 'audio/ogg'
              ? 'ogg'
              : 'm4a',
  };
}
