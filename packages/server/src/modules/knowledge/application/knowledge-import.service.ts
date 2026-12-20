import { Inject, Injectable } from '@nestjs/common';
import type { KnowledgeItem } from '@prisma/client';
import { z } from 'zod';
import { badRequest } from '../../../shared/errors/domain-error.js';
import { sha256Hex } from '../../../shared/utils/text.util.js';
import { assertSources, type KnowledgeScope } from '../domain/knowledge.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import {
  chunkKnowledgeItem,
  DEFAULT_KNOWLEDGE_CHUNKER_POLICY,
} from '../domain/knowledge-chunker.js';
import { KnowledgeService } from './knowledge.service.js';

export type KnowledgeImportFormat = 'json' | 'jsonl' | 'markdown';
export type KnowledgeImportTargetStatus = 'DRAFT' | 'REVIEW';

export interface KnowledgeImportInput {
  format?: KnowledgeImportFormat;
  content?: string;
  items?: unknown[];
  targetStatus?: KnowledgeImportTargetStatus;
}

export interface KnowledgeImportChunkPreview {
  chunkIndex: number;
  section?: string;
  text: string;
  charCount: number;
}

export interface KnowledgeImportPreviewItem {
  index: number;
  externalId?: string;
  title?: string;
  ok: boolean;
  errors: string[];
  warnings: string[];
  chunkCount: number;
  estimatedTokens: number;
  chunksPreview: KnowledgeImportChunkPreview[];
}

export interface KnowledgeImportPreviewResult {
  format: KnowledgeImportFormat;
  targetStatus: KnowledgeImportTargetStatus;
  total: number;
  valid: number;
  invalid: number;
  items: KnowledgeImportPreviewItem[];
}

export interface KnowledgeImportResultItem {
  index: number;
  externalId?: string;
  knowledgeItemId?: string;
  status: 'created' | 'skipped' | 'failed';
  knowledgeStatus?: KnowledgeImportTargetStatus;
  reason?: string;
}

export interface KnowledgeImportCommitResult {
  total: number;
  created: number;
  skipped: number;
  failed: number;
  items: KnowledgeImportResultItem[];
}

const itemSchema = z
  .object({
    externalId: z.string().trim().max(120).optional(),
    kind: z.enum(['GUIDE', 'PEST_DISEASE', 'SAFETY_NOTICE', 'CARE_NOTE']),
    title: z.string().trim().min(1).max(240),
    summary: z.string().trim().min(1),
    content: z.union([z.array(z.unknown()), z.string()]).optional(),
    scope: z.record(z.string(), z.unknown()),
    sources: z.array(z.unknown()),
    validFrom: z.string().optional().nullable(),
    validTo: z.string().optional().nullable(),
  })
  .strict();

type RawImportItem = z.infer<typeof itemSchema>;

interface ValidatedImportItem {
  index: number;
  externalId?: string;
  externalKey: string;
  normalized: RawImportItem & { content: unknown[] };
  errors: string[];
  warnings: string[];
  chunkCount: number;
  estimatedTokens: number;
  chunksPreview: KnowledgeImportChunkPreview[];
}

@Injectable()
export class KnowledgeImportService {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
    private readonly knowledge: KnowledgeService,
  ) {}

  async preview(
    input: KnowledgeImportInput,
  ): Promise<KnowledgeImportPreviewResult> {
    const validated = await this.validate(input);
    const items = validated.items.map((item) => ({
      index: item.index,
      ...(item.externalId ? { externalId: item.externalId } : {}),
      ...(item.normalized.title ? { title: item.normalized.title } : {}),
      ok: item.errors.length === 0,
      errors: item.errors,
      warnings: item.warnings,
      chunkCount: item.chunkCount,
      estimatedTokens: item.estimatedTokens,
      chunksPreview: item.chunksPreview,
    }));
    return {
      format: validated.format,
      targetStatus: validated.targetStatus,
      total: items.length,
      valid: items.filter((item) => item.ok).length,
      invalid: items.filter((item) => !item.ok).length,
      items,
    };
  }

  async commit(
    input: KnowledgeImportInput,
    authorId: string,
  ): Promise<KnowledgeImportCommitResult> {
    const validated = await this.validate(input);
    const results: KnowledgeImportResultItem[] = [];
    const seenKeys = new Set<string>();
    for (const item of validated.items) {
      if (item.errors.length > 0) {
        results.push({
          index: item.index,
          ...(item.externalId ? { externalId: item.externalId } : {}),
          status: 'failed',
          reason: item.errors[0],
        });
        continue;
      }
      if (seenKeys.has(item.externalKey)) {
        results.push({
          index: item.index,
          externalId: item.externalKey,
          status: 'skipped',
          reason: 'EXTERNAL_ID_EXISTS',
        });
        continue;
      }
      seenKeys.add(item.externalKey);
      const existing = await this.repo.findItemByExternalId(item.externalKey);
      if (existing) {
        results.push({
          index: item.index,
          externalId: item.externalKey,
          knowledgeItemId: existing.id,
          status: 'skipped',
          reason: 'EXTERNAL_ID_EXISTS',
        });
        continue;
      }
      try {
        const created = await this.knowledge.createItem(authorId, {
          externalId: item.externalKey,
          kind: item.normalized.kind,
          title: item.normalized.title,
          summary: item.normalized.summary,
          content: item.normalized.content,
          scope: item.normalized.scope,
          sources: item.normalized.sources,
          ...(item.normalized.validFrom
            ? { validFrom: item.normalized.validFrom }
            : {}),
          ...(item.normalized.validTo
            ? { validTo: item.normalized.validTo }
            : {}),
        });
        let target = validated.targetStatus;
        if (target === 'REVIEW') {
          const submitted = await this.knowledge.submitForReview(created.id);
          if (submitted.status !== 'REVIEW') target = 'DRAFT';
        }
        results.push({
          index: item.index,
          externalId: item.externalKey,
          knowledgeItemId: created.id,
          status: 'created',
          knowledgeStatus: target,
        });
      } catch (error) {
        results.push({
          index: item.index,
          externalId: item.externalKey,
          status: 'failed',
          reason: error instanceof Error ? error.message : 'IMPORT_FAILED',
        });
      }
    }
    return {
      total: results.length,
      created: results.filter((item) => item.status === 'created').length,
      skipped: results.filter((item) => item.status === 'skipped').length,
      failed: results.filter((item) => item.status === 'failed').length,
      items: results,
    };
  }

  async validate(input: KnowledgeImportInput): Promise<{
    format: KnowledgeImportFormat;
    targetStatus: KnowledgeImportTargetStatus;
    items: ValidatedImportItem[];
  }> {
    const format = input.format ?? detectFormat(input);
    const rawItems = parseImportItems(input, format);
    const targetStatus = input.targetStatus ?? 'DRAFT';
    const species = new Set(
      (await this.repo.listReferenceEntries('SPECIES', true))
        .map((entry) => entry.code)
        .filter((code): code is string => Boolean(code)),
    );
    const provinces = new Set(
      (await this.repo.listReferenceEntries('PROVINCE', true))
        .map((entry) => entry.code)
        .filter((code): code is string => Boolean(code)),
    );
    const seenExternal = new Set<string>();
    const seenContent = new Set<string>();
    const items: ValidatedImportItem[] = [];
    for (let index = 0; index < rawItems.length; index += 1) {
      const parsed = itemSchema.safeParse(rawItems[index]);
      if (!parsed.success) {
        items.push({
          index,
          externalKey: '',
          normalized: {
            kind: 'GUIDE',
            title: '',
            summary: '',
            content: [],
            scope: {},
            sources: [],
          } as unknown as RawImportItem & { content: unknown[] },
          errors: parsed.error.issues.map((issue) => issue.message),
          warnings: [],
          chunkCount: 0,
          estimatedTokens: 0,
          chunksPreview: [],
        });
        continue;
      }
      const raw = parsed.data;
      const content = Array.isArray(raw.content)
        ? raw.content
        : raw.content
          ? [{ type: 'paragraph', text: raw.content }]
          : [];
      const errors: string[] = [];
      const warnings: string[] = [];
      try {
        assertSources(raw.sources);
      } catch {
        errors.push('KNOWLEDGE_SOURCES_REQUIRED');
      }
      validateScope(
        raw.scope as KnowledgeScope,
        species,
        provinces,
        errors,
        warnings,
      );
      if (raw.validFrom && Number.isNaN(Date.parse(raw.validFrom))) {
        errors.push('INVALID_VALID_FROM');
      }
      if (raw.validTo && Number.isNaN(Date.parse(raw.validTo))) {
        errors.push('INVALID_VALID_TO');
      }
      if (
        raw.validFrom &&
        raw.validTo &&
        !Number.isNaN(Date.parse(raw.validFrom)) &&
        !Number.isNaN(Date.parse(raw.validTo)) &&
        Date.parse(raw.validFrom) > Date.parse(raw.validTo)
      ) {
        errors.push('INVALID_VALID_RANGE');
      }
      const chunked = chunkKnowledgeItem({
        title: raw.title,
        summary: raw.summary,
        content,
      });
      if (chunked.truncated) errors.push('TOO_MANY_CHUNKS');
      warnings.push(...chunked.warnings);
      const externalKey =
        raw.externalId?.trim() ||
        `import:${sha256Hex(
          JSON.stringify({
            kind: raw.kind,
            title: raw.title,
            summary: raw.summary,
            content,
            scope: raw.scope,
            sources: raw.sources,
            validFrom: raw.validFrom ?? null,
            validTo: raw.validTo ?? null,
          }),
        )}`;
      if (raw.externalId) {
        if (seenExternal.has(externalKey)) {
          errors.push('DUPLICATE_EXTERNAL_ID');
        }
        seenExternal.add(externalKey);
        if (await this.repo.findItemByExternalId(externalKey)) {
          warnings.push('EXTERNAL_ID_EXISTS');
        }
      }
      const contentKey = sha256Hex(
        JSON.stringify({ title: raw.title, summary: raw.summary, content }),
      );
      if (seenContent.has(contentKey)) warnings.push('DUPLICATE_CONTENT');
      seenContent.add(contentKey);
      if (
        raw.scope &&
        !raw.scope.all &&
        !raw.scope.speciesIds &&
        !raw.scope.regionCodes
      ) {
        warnings.push('SCOPE_NOT_NARROWED');
      }
      const estimatedTokens = chunked.chunks.reduce(
        (sum, chunk) => sum + Math.ceil(chunk.text.length / 4),
        0,
      );
      items.push({
        index,
        ...(raw.externalId ? { externalId: raw.externalId } : {}),
        externalKey,
        normalized: { ...raw, content },
        errors,
        warnings: [...new Set(warnings)],
        chunkCount: chunked.chunks.length,
        estimatedTokens,
        chunksPreview: chunked.chunks.slice(0, 5).map((chunk) => ({
          chunkIndex: chunk.metadata.chunkIndex,
          ...(chunk.metadata.section
            ? { section: chunk.metadata.section }
            : {}),
          text: chunk.text.slice(0, 500),
          charCount: chunk.metadata.charCount,
        })),
      });
    }
    return { format, targetStatus, items };
  }

  /** Preview/commit test convenience alias. */
  async getItemForTest(externalId: string): Promise<KnowledgeItem | null> {
    return this.repo.findItemByExternalId(externalId);
  }
}

function validateScope(
  scope: KnowledgeScope,
  species: Set<string>,
  provinces: Set<string>,
  errors: string[],
  warnings: string[],
): void {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) {
    errors.push('INVALID_SCOPE');
    return;
  }
  if (scope.all === true) return;
  if (scope.speciesIds) {
    if (!Array.isArray(scope.speciesIds) || scope.speciesIds.length === 0) {
      errors.push('INVALID_SPECIES_SCOPE');
    } else {
      for (const id of scope.speciesIds) {
        if (!species.has(id)) errors.push(`UNKNOWN_SPECIES:${id}`);
      }
    }
  }
  if (scope.regionCodes) {
    if (!Array.isArray(scope.regionCodes) || scope.regionCodes.length === 0) {
      errors.push('INVALID_REGION_SCOPE');
    } else {
      for (const code of scope.regionCodes) {
        if (!provinces.has(code)) errors.push(`UNKNOWN_REGION:${code}`);
      }
    }
  }
  if (!scope.all && !scope.speciesIds && !scope.regionCodes) {
    warnings.push('SCOPE_IS_EMPTY');
  }
}

function detectFormat(input: KnowledgeImportInput): KnowledgeImportFormat {
  if (input.items) return 'json';
  const content = input.content ?? '';
  if (!content.trim()) return 'json';
  const trimmed = content.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      return 'jsonl';
    }
  }
  if (
    trimmed.includes('\n') &&
    !trimmed.startsWith('---') &&
    !trimmed.startsWith('#')
  ) {
    return 'jsonl';
  }
  return 'markdown';
}

function parseImportItems(
  input: KnowledgeImportInput,
  format: KnowledgeImportFormat,
): unknown[] {
  if (input.items) return input.items;
  const content = input.content?.trim();
  if (!content) {
    throw badRequest(
      'IMPORT_CONTENT_REQUIRED',
      'Cần items hoặc content để import.',
    );
  }
  if (format === 'json') {
    try {
      const parsed = JSON.parse(content) as unknown;
      if (Array.isArray(parsed)) return parsed;
      if (
        parsed &&
        typeof parsed === 'object' &&
        'items' in parsed &&
        Array.isArray((parsed as { items: unknown }).items)
      ) {
        return (parsed as { items: unknown[] }).items;
      }
      return [parsed];
    } catch {
      throw badRequest('INVALID_IMPORT_JSON', 'Nội dung JSON không hợp lệ.');
    }
  }
  if (format === 'jsonl') {
    const lines = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return lines.map((line, index) => {
      try {
        return JSON.parse(line) as unknown;
      } catch {
        throw badRequest(
          'INVALID_IMPORT_JSONL',
          `Dòng JSONL ${index + 1} không hợp lệ.`,
        );
      }
    });
  }
  return [parseMarkdownItem(content)];
}

function parseMarkdownItem(content: string): unknown {
  let body = content.trim();
  const fields: Record<string, unknown> = {};
  if (body.startsWith('---')) {
    const end = body.indexOf('\n---', 3);
    if (end > 0) {
      const front = body.slice(3, end).trim();
      body = body.slice(end + 4).trim();
      for (const line of front.split(/\r?\n/)) {
        const separator = line.indexOf(':');
        if (separator <= 0) continue;
        const key = line.slice(0, separator).trim();
        const rawValue = line.slice(separator + 1).trim();
        try {
          fields[key] = JSON.parse(rawValue);
        } catch {
          fields[key] = rawValue;
        }
      }
    }
  }
  const blocks: unknown[] = [];
  let title = typeof fields.title === 'string' ? fields.title : '';
  let summary = typeof fields.summary === 'string' ? fields.summary : '';
  const paragraphs: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const text = heading[2]?.trim() ?? '';
      if (heading[1]?.length === 1 && !title) {
        title = text;
      } else {
        blocks.push({ type: 'heading', text });
      }
      continue;
    }
    if (!summary) {
      summary = trimmed;
      continue;
    }
    paragraphs.push(trimmed);
  }
  if (paragraphs.length > 0) {
    blocks.push({ type: 'paragraph', text: paragraphs.join('\n') });
  }
  return {
    ...(typeof fields.externalId === 'string'
      ? { externalId: fields.externalId }
      : {}),
    kind: typeof fields.kind === 'string' ? fields.kind : 'GUIDE',
    title,
    summary,
    content: blocks,
    scope: fields.scope ?? { all: true },
    sources: fields.sources ?? [],
    ...(typeof fields.validFrom === 'string'
      ? { validFrom: fields.validFrom }
      : {}),
    ...(typeof fields.validTo === 'string' ? { validTo: fields.validTo } : {}),
  };
}

export const KNOWLEDGE_IMPORT_DEFAULT_POLICY = DEFAULT_KNOWLEDGE_CHUNKER_POLICY;
