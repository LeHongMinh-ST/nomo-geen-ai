import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { preprocessVisionImage } from '../onnx-image.preprocess.js';

describe('preprocessVisionImage', () => {
  it('auto-orients EXIF, resizes to inputSize, normalizes RGB and only returns tensor metadata', async () => {
    const width = 64;
    const height = 32;
    const raw = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 3;
        if (x < width / 2) {
          raw[offset] = 255;
          raw[offset + 1] = 0;
          raw[offset + 2] = 0;
        } else {
          raw[offset] = 0;
          raw[offset + 1] = 0;
          raw[offset + 2] = 255;
        }
      }
    }
    const withExif = await sharp(raw, {
      raw: { width, height, channels: 3 },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const result = await preprocessVisionImage(withExif, 'image/jpeg', 32);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.keys(result).sort()).toEqual([
      'dims',
      'ok',
      'qualityFlags',
      'tensor',
    ]);
    expect(result.dims).toEqual([1, 3, 32, 32]);
    expect(result.tensor).toHaveLength(3 * 32 * 32);
    expect(result.qualityFlags).toEqual([]);
    const plane = 32 * 32;
    // Orientation 6 xoay ảnh 90°: nửa trái (đỏ) thành nửa trên, nửa phải (xanh) thành nửa dưới.
    expect(result.tensor[0]).toBeGreaterThan(1.5);
    expect(result.tensor[2 * plane]).toBeLessThan(-1);
    const bottomLeft = (31 - 1) * 32;
    expect(result.tensor[bottomLeft]).toBeLessThan(-1);
    expect(result.tensor[2 * plane + bottomLeft]).toBeGreaterThan(1.5);
  });

  it('rejects unsupported MIME, mismatched MIME/format and corrupt bytes', async () => {
    const png = await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .png()
      .toBuffer();

    await expect(preprocessVisionImage(png, 'image/gif', 32)).resolves.toEqual({
      ok: false,
      reason: 'UNSUPPORTED_IMAGE_MIME',
    });
    await expect(preprocessVisionImage(png, 'image/jpeg', 32)).resolves.toEqual(
      { ok: false, reason: 'IMAGE_DECODE_FAILED' },
    );
    await expect(
      preprocessVisionImage(Buffer.from('bad'), 'image/png', 32),
    ).resolves.toEqual({ ok: false, reason: 'IMAGE_DECODE_FAILED' });
  });

  it('flags LOW_RESOLUTION when source dimensions are smaller than inputSize', async () => {
    const small = await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .png()
      .toBuffer();

    const result = await preprocessVisionImage(small, 'image/png', 32);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.qualityFlags).toEqual(['LOW_RESOLUTION']);
  });
});
