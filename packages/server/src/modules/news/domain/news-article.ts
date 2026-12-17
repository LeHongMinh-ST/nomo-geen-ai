import { badRequest } from '../../../shared/errors/domain-error.js';
import { normalizeText } from '../../../shared/utils/text.util.js';

export interface NewsSource {
  title: string;
  url?: string;
  publisher?: string;
}

export interface NewsArticleFields {
  title: string;
  summary: string;
  bodyBlocks: unknown[];
  category: string;
  tags: string[];
  regionCodes: string[];
  sources: NewsSource[];
  coverMediaId?: string | null;
  author?: string | null;
}

export function assertPublishable(fields: {
  title: string;
  summary: string;
  bodyBlocks: unknown[];
  sources: unknown[];
}): void {
  if (!fields.title.trim() || !fields.summary.trim()) {
    throw badRequest(
      'NEWS_CONTENT_REQUIRED',
      'Bài viết cần tiêu đề và tóm tắt.',
    );
  }
  if (!Array.isArray(fields.bodyBlocks) || fields.bodyBlocks.length === 0) {
    throw badRequest('NEWS_BODY_REQUIRED', 'Bài viết cần nội dung.');
  }
  if (!Array.isArray(fields.sources) || fields.sources.length === 0) {
    throw badRequest(
      'NEWS_SOURCES_REQUIRED',
      'Bài viết cần ít nhất một nguồn.',
    );
  }
}

export function prioritizeByRegion<T extends { regionCodes: unknown }>(
  articles: T[],
  provinceCode?: string,
): T[] {
  if (!provinceCode) return articles;
  const normalized = normalizeText(provinceCode);
  const local: T[] = [];
  const national: T[] = [];
  for (const article of articles) {
    const regions = asStringArray(article.regionCodes);
    if (regions.length === 0) {
      national.push(article);
    } else if (regions.some((code) => normalizeText(code) === normalized)) {
      local.push(article);
    }
  }
  return [...local, ...national];
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}
