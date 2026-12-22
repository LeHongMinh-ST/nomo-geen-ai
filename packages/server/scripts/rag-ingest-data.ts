import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { KnowledgeService } from '../src/modules/knowledge/application/knowledge.service.js';
import { KnowledgeImportService } from '../src/modules/knowledge/application/knowledge-import.service.js';
import type { ReindexKnowledgeSummary } from '../src/modules/knowledge/application/knowledge-reindex.service.js';
import { UnansweredQuestionService } from '../src/modules/knowledge/application/unanswered-question.service.js';
import { parseKnowledgeMarkdownDocument } from '../src/modules/knowledge/domain/knowledge-markdown.js';
import { PrismaKnowledgeRepository } from '../src/modules/knowledge/infrastructure/prisma-knowledge.repository.js';
import { PrismaService } from '../src/shared/database/prisma.service.js';
import { OutboxService } from '../src/shared/outbox/outbox.service.js';
import { loadProjectEnv } from './load-env.js';
import { buildKnowledgeReindexService } from './rag-runtime.js';

loadProjectEnv();

const DEFAULT_AUTHOR_ID =
  process.env.RAG_IMPORT_AUTHOR_ID ?? '01900000-0000-7000-8000-000000000101';
const DEFAULT_REVIEWER_ID =
  process.env.RAG_IMPORT_REVIEWER_ID ?? '01900000-0000-7000-8000-000000000102';

interface CliOptions {
  dir?: string;
  dryRun: boolean;
  approve: boolean;
  embed: boolean;
  force: boolean;
  json: boolean;
  help: boolean;
  limit?: number;
}

function usage(): string {
  return [
    'Usage: pnpm --dir packages/server rag:ingest-data -- [options]',
    '',
    'Import Markdown knowledge documents from rag-data/md into the knowledge DB.',
    '',
    'Options:',
    '  --dir <path>     Thư mục Markdown (mặc định rag-data/md)',
    '  --dry-run        Chỉ parse/validate, không ghi DB hay gọi embedding',
    '  --approve        Tạo item REVIEW rồi duyệt APPROVED (author/reviewer hệ thống)',
    '  --embed          Embed đồng bộ các item APPROVED sau khi import/duyệt',
    '  --force          Re-embed cả item đã EMBEDDED (dùng cùng --embed)',
    '  --limit <n>      Giới hạn số file xử lý (hữu ích để thử)',
    '  --json           Chỉ in JSON summary để parse',
    '  --help           Hiển thị trợ giúp',
    '',
    'Mặc định item được tạo ở trạng thái REVIEW. Không dùng --embed: cần',
    '--approve để xếp hàng embedding qua outbox worker của API.',
  ].join('\n');
}

function parsePositiveInt(flag: string, raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${flag} cần số nguyên dương, nhận: ${raw}`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${flag} phải lớn hơn 0: ${raw}`);
  }
  return value;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: false,
    approve: false,
    embed: false,
    force: false,
    json: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (arg === '--') continue;
    const [flag, inline] = arg.includes('=')
      ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)]
      : [arg, undefined];
    const nextValue = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (!next || next.startsWith('--')) {
        throw new Error(`${flag} cần giá trị`);
      }
      index += 1;
      return next;
    };
    switch (flag) {
      case '--dir':
        options.dir = nextValue();
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--approve':
        options.approve = true;
        break;
      case '--embed':
        options.embed = true;
        break;
      case '--force':
        options.force = true;
        break;
      case '--json':
        options.json = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      case '--limit':
        options.limit = parsePositiveInt(flag, nextValue());
        break;
      default:
        throw new Error(`Tham số không hỗ trợ: ${arg}`);
    }
  }
  if (options.dryRun && (options.approve || options.embed || options.force)) {
    throw new Error(
      '--dry-run không kết hợp với --approve/--embed/--force; chạy riêng.',
    );
  }
  if (options.force && !options.embed) {
    throw new Error('--force chỉ dùng cùng --embed.');
  }
  return options;
}

function resolveDataDir(input?: string): string {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const candidates = input
    ? [resolve(process.cwd(), input)]
    : [
        resolve(process.cwd(), 'rag-data/md'),
        resolve(process.cwd(), '../../rag-data/md'),
        resolve(scriptDir, '../rag-data/md'),
        resolve(scriptDir, '../../rag-data/md'),
      ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isDirectory()) {
      return candidate;
    }
  }
  throw new Error(
    `Không tìm thấy thư mục rag-data/md (đã thử: ${candidates.join(', ')}).`,
  );
}

function listMarkdownFiles(dir: string): string[] {
  const files: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort(
    (left, right) => left.name.localeCompare(right.name),
  );
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files;
}

async function approveKnowledgeItem(
  knowledge: KnowledgeService,
  itemId: string,
): Promise<'approved' | 'already_approved' | 'skipped'> {
  let item = await knowledge.getItem(itemId);
  if (item.status === 'APPROVED') return 'already_approved';
  if (item.status === 'DRAFT') {
    item = await knowledge.submitForReview(itemId);
  }
  if (item.status !== 'REVIEW') return 'skipped';
  await knowledge.approveItem(DEFAULT_REVIEWER_ID, itemId);
  return 'approved';
}

function printSummary(
  options: CliOptions,
  summary: Record<string, unknown>,
): void {
  if (options.json) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }
  const entries = Object.entries(summary).filter(
    ([key, value]) =>
      key !== 'errors' &&
      key !== 'invalidItems' &&
      key !== 'embedding' &&
      typeof value !== 'object',
  );
  console.log(
    `rag:ingest-data ${entries.map(([key, value]) => `${key}=${String(value)}`).join(' ')}`,
  );
  if (typeof summary.embedding === 'object' && summary.embedding !== null) {
    const embedding = summary.embedding as Record<string, unknown>;
    console.log(
      `embedding total=${String(embedding.total)} processed=${String(embedding.processed)} embedded=${String(embedding.embedded)} skipped=${String(embedding.skipped)} failed=${String(embedding.failed)} chunks=${String(embedding.chunks)}`,
    );
  }
  const errors = Array.isArray(summary.errors) ? summary.errors : [];
  for (const error of errors) console.log(`- lỗi: ${String(error)}`);
  const invalidItems = Array.isArray(summary.invalidItems)
    ? summary.invalidItems
    : [];
  for (const item of invalidItems) {
    console.log(`- invalid: ${JSON.stringify(item)}`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  const dir = resolveDataDir(options.dir);
  const allFiles = listMarkdownFiles(dir);
  const files = options.limit ? allFiles.slice(0, options.limit) : allFiles;
  if (files.length === 0) {
    throw new Error(`Không có file .md trong ${dir}.`);
  }

  const parsed = files.map((file) => ({
    file,
    item: parseKnowledgeMarkdownDocument(readFileSync(file, 'utf8')),
  }));
  const rawItems = parsed.map((entry) => entry.item);

  Logger.overrideLogger(false);
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const useOutbox = options.approve && !options.embed;
    const repo = new PrismaKnowledgeRepository(
      prisma,
      useOutbox ? new OutboxService() : undefined,
    );
    const unanswered = new UnansweredQuestionService(repo);
    const knowledge = new KnowledgeService(repo, unanswered);
    const importer = new KnowledgeImportService(repo, knowledge);

    if (options.dryRun) {
      const validation = await importer.preview({
        items: rawItems,
        targetStatus: 'REVIEW',
      });
      const invalidItems = validation.items
        .filter((item) => !item.ok)
        .map((item) => ({
          index: item.index,
          file: relative(dir, parsed[item.index]?.file ?? ''),
          externalId: item.externalId,
          errors: item.errors,
        }));
      const warningCounts: Record<string, number> = {};
      for (const item of validation.items) {
        for (const warning of item.warnings) {
          warningCounts[warning] = (warningCounts[warning] ?? 0) + 1;
        }
      }
      const chunks = validation.items.reduce(
        (sum, item) => sum + (item.ok ? item.chunkCount : 0),
        0,
      );
      printSummary(options, {
        dir,
        dryRun: true,
        files: files.length,
        total: validation.total,
        valid: validation.valid,
        invalid: validation.invalid,
        chunks,
        warnings: warningCounts,
        invalidItems,
      });
      if (validation.invalid > 0) process.exitCode = 1;
      return;
    }

    const commit = await importer.commit(
      { items: rawItems, targetStatus: 'REVIEW' },
      DEFAULT_AUTHOR_ID,
    );
    const errors: string[] = [];
    let approvedNow = 0;
    let alreadyApproved = 0;
    const knowledgeItemIds = new Set<string>();

    for (const result of commit.items) {
      const label =
        result.externalId ??
        relative(dir, parsed[result.index]?.file ?? `#${result.index}`);
      if (result.knowledgeItemId) knowledgeItemIds.add(result.knowledgeItemId);
      if (result.status === 'failed') {
        errors.push(`${label}: ${result.reason ?? 'IMPORT_FAILED'}`);
        continue;
      }
      if (!options.approve || !result.knowledgeItemId) continue;
      try {
        const outcome = await approveKnowledgeItem(
          knowledge,
          result.knowledgeItemId,
        );
        if (outcome === 'approved') approvedNow += 1;
        else if (outcome === 'already_approved') alreadyApproved += 1;
        else errors.push(`${label}: không duyệt được ở trạng thái hiện tại.`);
      } catch (error) {
        errors.push(
          `${label}: ${error instanceof Error ? error.message : 'APPROVE_FAILED'}`,
        );
      }
    }

    let reindexSummary: ReindexKnowledgeSummary | undefined;
    if (options.embed && knowledgeItemIds.size > 0) {
      const reindex = buildKnowledgeReindexService(prisma);
      reindexSummary = await reindex.run({
        itemIds: [...knowledgeItemIds],
        limit: Math.max(knowledgeItemIds.size, 1),
        force: options.force,
      });
      for (const item of reindexSummary.items) {
        if (item.status === 'failed') {
          errors.push(
            `${item.knowledgeItemId}@${item.version}: ${item.reason ?? 'EMBEDDING_FAILED'}`,
          );
        }
      }
    }

    const summary = {
      dir,
      dryRun: false,
      files: files.length,
      total: commit.total,
      created: commit.created,
      skipped: commit.skipped,
      failed: commit.failed,
      approved: approvedNow,
      alreadyApproved,
      embeddingQueued: useOutbox ? approvedNow : 0,
      embedding: reindexSummary
        ? {
            total: reindexSummary.total,
            processed: reindexSummary.processed,
            embedded: reindexSummary.embedded,
            skipped: reindexSummary.skipped,
            failed: reindexSummary.failed,
            chunks: reindexSummary.chunks,
          }
        : null,
      errors,
    };
    printSummary(options, summary);
    if (errors.length > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
