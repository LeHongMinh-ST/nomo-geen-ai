import { badRequest } from '../errors/domain-error.js';

export interface MultipartFileLike {
  mimetype: string;
  filename: string;
  toBuffer(): Promise<Buffer>;
}

export interface MultipartRequestLike {
  file(): Promise<MultipartFileLike | undefined>;
}

export interface MultipartUpload {
  data: Buffer;
  mime: string;
  originalName: string;
}

const MULTIPART_LIMIT_CODES: Record<string, true> = {
  FST_REQ_FILE_TOO_LARGE: true,
  FST_FILES_LIMIT: true,
  FST_PARTS_LIMIT: true,
  FST_FIELDS_LIMIT: true,
};

export async function readMultipartUpload(
  request: MultipartRequestLike,
): Promise<MultipartUpload> {
  try {
    const part = await request.file();
    if (!part) {
      throw badRequest('MEDIA_FILE_REQUIRED', 'Chưa chọn tệp để tải lên.');
    }
    const data = await part.toBuffer();
    return {
      data,
      mime: part.mimetype,
      originalName: part.filename,
    };
  } catch (error) {
    if (isMultipartLimitError(error)) {
      throw badRequest('MEDIA_TOO_LARGE', 'Tệp vượt quá giới hạn cho phép.');
    }
    throw error;
  }
}

function isMultipartLimitError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown; statusCode?: unknown };
  if (
    typeof candidate.code === 'string' &&
    MULTIPART_LIMIT_CODES[candidate.code]
  ) {
    return true;
  }
  return candidate.statusCode === 413;
}
