import { Injectable } from '@nestjs/common';
import { type NewsStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { uuidv7 } from '../../../shared/utils/uuid-v7.js';
import type {
  CreateNewsArticleInput,
  NewsRepository,
  UpdateNewsArticleInput,
} from '../domain/news.repository.js';

const json = (value: unknown): Prisma.InputJsonValue =>
  (value ?? {}) as Prisma.InputJsonValue;

@Injectable()
export class PrismaNewsRepository implements NewsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateNewsArticleInput) {
    return this.prisma.newsArticle.create({
      data: {
        id: uuidv7(),
        slug: input.slug,
        title: input.title,
        summary: input.summary,
        bodyBlocks: json(input.bodyBlocks),
        coverMediaId: input.coverMediaId ?? null,
        category: input.category,
        tags: json(input.tags),
        regionCodes: json(input.regionCodes),
        sources: json(input.sources),
        author: input.author ?? null,
        status: input.status ?? 'DRAFT',
        publishedAt: input.publishedAt ?? null,
        createdBy: input.createdBy,
      },
    });
  }

  findById(id: string) {
    return this.prisma.newsArticle.findUnique({ where: { id } });
  }

  findBySlug(slug: string) {
    return this.prisma.newsArticle.findUnique({ where: { slug } });
  }

  update(id: string, input: UpdateNewsArticleInput) {
    return this.prisma.newsArticle.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.bodyBlocks !== undefined
          ? { bodyBlocks: json(input.bodyBlocks) }
          : {}),
        ...(input.coverMediaId !== undefined
          ? { coverMediaId: input.coverMediaId }
          : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.tags !== undefined ? { tags: json(input.tags) } : {}),
        ...(input.regionCodes !== undefined
          ? { regionCodes: json(input.regionCodes) }
          : {}),
        ...(input.sources !== undefined
          ? { sources: json(input.sources) }
          : {}),
        ...(input.author !== undefined ? { author: input.author } : {}),
        revision: { increment: 1 },
      },
    });
  }

  listPublished(now: Date) {
    return this.prisma.newsArticle.findMany({
      where: {
        OR: [
          { status: 'PUBLISHED', publishedAt: { lte: now } },
          { status: 'PUBLISHED', publishedAt: null },
          { status: 'SCHEDULED', publishedAt: { lte: now } },
        ],
      },
      orderBy: { publishedAt: 'desc' },
      take: 100,
    });
  }

  listAll() {
    return this.prisma.newsArticle.findMany({
      orderBy: { updatedAt: 'desc' },
    });
  }

  setStatus(id: string, status: NewsStatus, publishedAt?: Date | null) {
    return this.prisma.newsArticle.update({
      where: { id },
      data: {
        status,
        ...(publishedAt !== undefined ? { publishedAt } : {}),
      },
    });
  }
}
