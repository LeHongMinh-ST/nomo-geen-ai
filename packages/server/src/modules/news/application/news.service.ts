import { Inject, Injectable } from '@nestjs/common';
import type { NewsArticle } from '@prisma/client';
import {
  badRequest,
  conflict,
  notFound,
} from '../../../shared/errors/domain-error.js';
import { normalizeSlug } from '../../../shared/utils/text.util.js';
import {
  NEWS_REPOSITORY,
  type NewsRepository,
} from '../domain/news.repository.js';
import {
  assertPublishable,
  prioritizeByRegion,
} from '../domain/news-article.js';

export interface CreateNewsInput {
  slug?: string;
  title: string;
  summary: string;
  bodyBlocks: unknown[];
  coverMediaId?: string;
  category: string;
  tags?: string[];
  regionCodes?: string[];
  sources: unknown[];
  author?: string;
}

export interface UpdateNewsInput {
  title?: string;
  summary?: string;
  bodyBlocks?: unknown[];
  coverMediaId?: string | null;
  category?: string;
  tags?: string[];
  regionCodes?: string[];
  sources?: unknown[];
  author?: string | null;
}

@Injectable()
export class NewsService {
  constructor(@Inject(NEWS_REPOSITORY) private readonly repo: NewsRepository) {}

  async createDraft(actorId: string, input: CreateNewsInput) {
    const slug = normalizeSlug(input.slug ?? input.title);
    if (!slug) {
      throw badRequest('INVALID_NEWS_SLUG', 'Slug bài viết không hợp lệ.');
    }
    const existing = await this.repo.findBySlug(slug);
    if (existing) {
      throw conflict('NEWS_SLUG_TAKEN', 'Slug bài viết đã tồn tại.');
    }
    const article = await this.repo.create({
      slug,
      title: input.title.trim(),
      summary: input.summary.trim(),
      bodyBlocks: input.bodyBlocks,
      coverMediaId: input.coverMediaId ?? null,
      category: input.category.trim(),
      tags: input.tags ?? [],
      regionCodes: input.regionCodes ?? [],
      sources: input.sources,
      author: input.author ?? null,
      createdBy: actorId,
      status: 'DRAFT',
    });
    return this.present(article);
  }

  async update(id: string, input: UpdateNewsInput) {
    const article = await this.requireById(id);
    const updated = await this.repo.update(article.id, input);
    return this.present(updated);
  }

  async publish(id: string) {
    const article = await this.requireById(id);
    assertPublishable({
      title: article.title,
      summary: article.summary,
      bodyBlocks: asArray(article.bodyBlocks),
      sources: asArray(article.sources),
    });
    const published = await this.repo.setStatus(
      id,
      'PUBLISHED',
      article.publishedAt ?? new Date(),
    );
    return this.present(published);
  }

  async schedule(id: string, publishedAt: string) {
    const article = await this.requireById(id);
    assertPublishable({
      title: article.title,
      summary: article.summary,
      bodyBlocks: asArray(article.bodyBlocks),
      sources: asArray(article.sources),
    });
    const date = new Date(publishedAt);
    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
      throw badRequest(
        'INVALID_SCHEDULE_TIME',
        'Thời điểm xuất bản phải ở tương lai.',
      );
    }
    const scheduled = await this.repo.setStatus(id, 'SCHEDULED', date);
    return this.present(scheduled);
  }

  async archive(id: string) {
    await this.requireById(id);
    return this.present(await this.repo.setStatus(id, 'ARCHIVED'));
  }

  async listPublic(query: {
    category?: string;
    regionCode?: string;
    limit?: number;
  }) {
    const published = await this.repo.listPublished(new Date());
    const filtered = query.category
      ? published.filter((article) => article.category === query.category)
      : published;
    const prioritized = prioritizeByRegion(filtered, query.regionCode);
    return prioritized
      .slice(0, query.limit ?? 20)
      .map((article) => this.present(article, true));
  }

  async getPublic(slug: string) {
    const article = await this.repo.findBySlug(slug);
    if (!article) {
      throw notFound('NEWS_NOT_FOUND', 'Không tìm thấy bài viết.');
    }
    const visible =
      article.status === 'PUBLISHED' ||
      (article.status === 'SCHEDULED' &&
        article.publishedAt !== null &&
        article.publishedAt <= new Date());
    if (!visible) {
      throw notFound('NEWS_NOT_FOUND', 'Không tìm thấy bài viết.');
    }
    return this.present(article);
  }

  listAll() {
    return this.repo
      .listAll()
      .then((items) => items.map((item) => this.present(item)));
  }

  importExternalDraft(actorId: string, input: CreateNewsInput) {
    return this.createDraft(actorId, input);
  }

  private async requireById(id: string) {
    const article = await this.repo.findById(id);
    if (!article) {
      throw notFound('NEWS_NOT_FOUND', 'Không tìm thấy bài viết.');
    }
    return article;
  }

  private present(article: NewsArticle, compact = false) {
    return {
      articleId: article.id,
      slug: article.slug,
      title: article.title,
      summary: article.summary,
      ...(compact ? {} : { bodyBlocks: article.bodyBlocks }),
      coverMediaId: article.coverMediaId,
      category: article.category,
      tags: asArray(article.tags),
      regionCodes: asArray(article.regionCodes),
      ...(compact ? {} : { sources: article.sources }),
      author: article.author,
      status: article.status,
      publishedAt: article.publishedAt,
      revision: article.revision,
      createdAt: article.createdAt,
      updatedAt: article.updatedAt,
    };
  }
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
