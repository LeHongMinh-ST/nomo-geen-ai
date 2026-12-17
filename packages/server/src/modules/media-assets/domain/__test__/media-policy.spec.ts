import { describe, expect, it } from 'vitest';
import {
  detectAudioMime,
  detectImageMime,
  validateMediaUpload,
} from '../media-policy.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WEBP'),
]);
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const WAV = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.alloc(4),
  Buffer.from('WAVE'),
  Buffer.alloc(4),
]);
const OGG = Buffer.from('OggS\0\0\0\0', 'binary');
const MP3_ID3 = Buffer.from('ID3\x04\0\0\0\0', 'binary');
const MP3_FRAME = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
const MP4 = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from('ftypM4A '),
]);

describe('media magic byte detection', () => {
  it('detects image and audio containers', () => {
    expect(detectImageMime(PNG)).toBe('image/png');
    expect(detectImageMime(JPEG)).toBe('image/jpeg');
    expect(detectImageMime(WEBP)).toBe('image/webp');
    expect(detectImageMime(Buffer.from('not an image'))).toBeNull();
    expect(detectAudioMime(WEBM)).toBe('audio/webm');
    expect(detectAudioMime(WAV)).toBe('audio/wav');
    expect(detectAudioMime(OGG)).toBe('audio/ogg');
    expect(detectAudioMime(MP3_ID3)).toBe('audio/mpeg');
    expect(detectAudioMime(MP3_FRAME)).toBe('audio/mpeg');
    expect(detectAudioMime(MP4)).toBe('audio/mp4');
    expect(detectAudioMime(Buffer.from('not audio'))).toBeNull();
  });
});

describe('validateMediaUpload', () => {
  it('accepts matching image and audio magic bytes', () => {
    expect(
      validateMediaUpload({
        purpose: 'DIAGNOSIS_PHOTO',
        mime: 'image/png',
        data: PNG,
      }),
    ).toEqual({ mime: 'image/png', extension: 'png' });
    expect(
      validateMediaUpload({
        purpose: 'CAPTURE_AUDIO',
        mime: 'audio/x-wav',
        data: WAV,
      }),
    ).toEqual({ mime: 'audio/wav', extension: 'wav' });
    expect(
      validateMediaUpload({
        purpose: 'CAPTURE_AUDIO',
        mime: 'audio/webm; codecs=opus',
        data: WEBM,
      }).mime,
    ).toBe('audio/webm');
  });

  it('rejects wrong type, header mismatch and empty files', () => {
    expect(() =>
      validateMediaUpload({
        purpose: 'DIAGNOSIS_PHOTO',
        mime: 'image/png',
        data: Buffer.from('plain text'),
      }),
    ).toThrow(/JPEG, PNG/);
    expect(() =>
      validateMediaUpload({
        purpose: 'DIAGNOSIS_PHOTO',
        mime: 'image/png',
        data: JPEG,
      }),
    ).toThrow(/không khớp/);
    expect(() =>
      validateMediaUpload({
        purpose: 'CAPTURE_AUDIO',
        mime: 'audio/mpeg',
        data: Buffer.from('fake-mp3'),
      }),
    ).toThrow(/không phải âm thanh/);
    expect(() =>
      validateMediaUpload({
        purpose: 'CAPTURE_AUDIO',
        mime: 'audio/wav',
        data: WEBM,
      }),
    ).toThrow(/không khớp/);
    expect(() =>
      validateMediaUpload({
        purpose: 'CAPTURE_AUDIO',
        mime: 'image/png',
        data: WAV,
      }),
    ).toThrow(/WebM, WAV/);
    expect(() =>
      validateMediaUpload({
        purpose: 'CAPTURE_AUDIO',
        mime: 'audio/wav',
        data: Buffer.alloc(0),
      }),
    ).toThrow(/rỗng/);
  });
});
