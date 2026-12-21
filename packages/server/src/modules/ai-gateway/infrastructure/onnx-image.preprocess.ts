import sharp from 'sharp';

const ALLOWED_FORMAT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const IMAGENET_MEAN = [0.485, 0.456, 0.406] as const;
const IMAGENET_STD = [0.229, 0.224, 0.225] as const;

export type PreprocessVisionImageResult =
  | {
      ok: true;
      tensor: Float32Array;
      dims: [number, number, number, number];
      qualityFlags: string[];
    }
  | { ok: false; reason: 'UNSUPPORTED_IMAGE_MIME' | 'IMAGE_DECODE_FAILED' };

/**
 * Decode ảnh JPEG/PNG/WebP, resize cover về inputSize, tự xoay theo EXIF rồi bỏ
 * toàn bộ metadata (EXIF/ICC), chuẩn hóa ImageNet và trả tensor NCHW float32.
 */
export async function preprocessVisionImage(
  data: Buffer,
  mime: string,
  inputSize: number,
): Promise<PreprocessVisionImageResult> {
  const normalizedMime = mime.trim().toLowerCase();
  const expectedFormat = ALLOWED_FORMAT_BY_MIME[normalizedMime];
  if (!expectedFormat) return { ok: false, reason: 'UNSUPPORTED_IMAGE_MIME' };
  if (data.length === 0) return { ok: false, reason: 'IMAGE_DECODE_FAILED' };

  try {
    const metadata = await sharp(data, { failOn: 'error' }).metadata();
    if (metadata.format !== expectedFormat) {
      return { ok: false, reason: 'IMAGE_DECODE_FAILED' };
    }
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    const qualityFlags: string[] = [];
    if (width < inputSize || height < inputSize) {
      qualityFlags.push('LOW_RESOLUTION');
    }

    const { data: raw, info } = await sharp(data, { failOn: 'error' })
      .rotate()
      .resize({
        width: inputSize,
        height: inputSize,
        fit: 'cover',
        position: 'centre',
      })
      .toColourspace('srgb')
      .flatten({ background: { r: 0, g: 0, b: 0 } })
      .raw()
      .toBuffer({ resolveWithObject: true });

    const expectedBytes = inputSize * inputSize * 3;
    if (info.channels !== 3 || raw.length !== expectedBytes) {
      return { ok: false, reason: 'IMAGE_DECODE_FAILED' };
    }

    const plane = inputSize * inputSize;
    const tensor = new Float32Array(3 * plane);
    for (let index = 0; index < plane; index += 1) {
      const pixel = index * 3;
      const r = (raw[pixel] ?? 0) / 255;
      const g = (raw[pixel + 1] ?? 0) / 255;
      const b = (raw[pixel + 2] ?? 0) / 255;
      tensor[index] = (r - IMAGENET_MEAN[0]) / IMAGENET_STD[0];
      tensor[plane + index] = (g - IMAGENET_MEAN[1]) / IMAGENET_STD[1];
      tensor[2 * plane + index] = (b - IMAGENET_MEAN[2]) / IMAGENET_STD[2];
    }

    return {
      ok: true,
      tensor,
      dims: [1, 3, inputSize, inputSize],
      qualityFlags,
    };
  } catch {
    return { ok: false, reason: 'IMAGE_DECODE_FAILED' };
  }
}
