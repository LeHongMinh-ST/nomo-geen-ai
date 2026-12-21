import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiCallLogService } from '../src/modules/ai-gateway/application/ai-call-log.service.js';
import { AiGatewayService } from '../src/modules/ai-gateway/application/ai-gateway.service.js';
import { ModelRouterService } from '../src/modules/ai-gateway/application/model-router.service.js';
import { ProviderRegistry } from '../src/modules/ai-gateway/application/provider-registry.service.js';
import { AiRoutingConfigService } from '../src/modules/ai-gateway/infrastructure/config/ai-routing.config.js';
import { KnowledgeChunkService } from '../src/modules/knowledge/application/knowledge-chunk.service.js';
import { KnowledgeIngestionService } from '../src/modules/knowledge/application/knowledge-ingestion.service.js';
import { KnowledgeReindexService } from '../src/modules/knowledge/application/knowledge-reindex.service.js';
import { PrismaKnowledgeRepository } from '../src/modules/knowledge/infrastructure/prisma-knowledge.repository.js';
import { PrismaKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/prisma-knowledge-chunk.index.js';
import { PrismaKnowledgeIngestionStateRepository } from '../src/modules/knowledge/infrastructure/prisma-knowledge-ingestion-state.repository.js';
import { QdrantKnowledgeChunkIndex } from '../src/modules/knowledge/infrastructure/qdrant-knowledge-chunk.index.js';
import { PrismaService } from '../src/shared/database/prisma.service.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();

interface CliOptions {
  dryRun: boolean;
  force: boolean;
  json: boolean;
  help: boolean;
  limit?: number;
  batch?: number;
  itemIds?: string[];
}

function usage(): string {
  return [
    'Usage: pnpm --dir packages/server rag:reindex -- [options]',
    '',
    'Options:',
    '  --dry-run            Chỉ báo cáo số item/chunk dự kiến, không ghi DB',
    '  --item-id <uuid>     Lọc item (lặp lại hoặc phân tách bằng dấu phẩy)',
    '  --limit <n>          Số item APPROVED tối đa (mặc định 100)',
    '  --batch <n>          Kích thước batch xử lý (mặc định 10)',
    '  --force              Re-embed cả item đã EMBEDDED đúng descriptor',
    '  --json               Chỉ in JSON summary để parse',
    '  --help               Hiển thị trợ giúp',
  ].join('\n');
}

function parsePositiveInt(flag: string, raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${flag} cần số nguyên dương, nhận: ${raw}`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${flag} cần số nguyên dương, nhận: ${raw}`);
  }
  return value;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: false,
    force: false,
    json: false,
    help: false,
  };
  const itemIds: string[] = [];
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
      case '--dry-run':
        options.dryRun = true;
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
      case '--batch':
        options.batch = parsePositiveInt(flag, nextValue());
        break;
      case '--item-id': {
        const values = nextValue()
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        if (values.length === 0) throw new Error('--item-id cần UUID');
        for (const value of values) {
          if (!uuidPattern.test(value)) {
            throw new Error(`--item-id không phải UUID hợp lệ: ${value}`);
          }
          itemIds.push(value);
        }
        break;
      }
      default:
        throw new Error(`Tham số không hỗ trợ: ${arg}`);
    }
  }
  if (itemIds.length > 0) options.itemIds = [...new Set(itemIds)];
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  Logger.overrideLogger(false);
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const config = new ConfigService(process.env as Record<string, unknown>);
    const routingConfig = new AiRoutingConfigService(config);
    const registry = new ProviderRegistry(config, routingConfig);
    const callLogs = new AiCallLogService(prisma);
    const router = new ModelRouterService(registry, callLogs, routingConfig);
    const gateway = new AiGatewayService(router);
    const repo = new PrismaKnowledgeRepository(prisma);
    const states = new PrismaKnowledgeIngestionStateRepository(prisma);
    const index =
      config.get<string>('VECTOR_STORE') === 'qdrant'
        ? new QdrantKnowledgeChunkIndex(prisma, config)
        : new PrismaKnowledgeChunkIndex(prisma);
    const chunks = new KnowledgeChunkService(repo, index);
    const ingestion = new KnowledgeIngestionService(
      gateway,
      chunks,
      undefined,
      states,
      config,
    );
    const reindex = new KnowledgeReindexService(
      repo,
      ingestion,
      index,
      undefined,
      states,
      routingConfig,
    );
    const summary = await reindex.run({
      dryRun: options.dryRun,
      force: options.force,
      limit: options.limit,
      batchSize: options.batch,
      itemIds: options.itemIds,
    });
    if (options.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(
        `rag:reindex dryRun=${summary.dryRun} force=${summary.force} total=${summary.total} processed=${summary.processed} embedded=${summary.embedded} skipped=${summary.skipped} failed=${summary.failed} chunks=${summary.chunks}`,
      );
      for (const item of summary.items) {
        if (item.status === 'failed' || item.reason) {
          console.log(
            `- ${item.knowledgeItemId}@${item.version} ${item.status}${item.reason ? ` (${item.reason})` : ''} chunks=${item.chunks}`,
          );
        }
      }
    }
    if (!summary.dryRun && summary.failed > 0) {
      process.exitCode = 1;
    }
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
