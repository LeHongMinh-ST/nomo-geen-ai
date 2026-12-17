import type { NewsArticle, NewsStatus } from '@prisma/client';

export const NEWS_REPOSITORY = Symbol('NEWS_REPOSITORY');

export interface CreateNewsArticleInput {
  slug: string;
  title: string;
  summary: string;
  bodyBlocks: unknown[];
  coverMediaId?: string | null;
  category: string;
  tags: string[];
  regionCodes: string[];
  sources: unknown[];
  author?: string | null;
  createdBy: string;
  status?: NewsStatus;
  publishedAt?: Date | null;
}

export interface UpdateNewsArticleInput {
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

export interface NewsRepository {
  create(input: CreateNewsArticleInput): Promise<NewsArticle>;
  findById(id: string): Promise<NewsArticle | null>;
  findBySlug(slug: string): Promise<NewsArticle | null>;
  update(id: string, input: UpdateNewsArticleInput): Promise<NewsArticle>;
  listPublished(now: Date): Promise<NewsArticle[]>;
  listAll(): Promise<NewsArticle[]>;
  setStatus(
    id: string,
    status: NewsStatus,
    publishedAt?: Date | null,
  ): Promise<NewsArticle>;
}
