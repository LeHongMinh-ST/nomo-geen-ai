import { readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { AiCallLogService } from '../../platform/ai-gateway/application/ai-call-log.service.js';
import { AiGatewayService } from '../../platform/ai-gateway/application/ai-gateway.service.js';
import { ModelRouterService } from '../../platform/ai-gateway/application/model-router.service.js';
import { ProviderRegistry } from '../../platform/ai-gateway/application/provider-registry.service.js';
import type {
  VisionAnalysisResult,
  VisionCatalogEntry,
} from '../../platform/ai-gateway/domain/ai.ports.js';
import type {
  OnnxOutputType,
  ProviderVisionThresholds,
} from '../../platform/ai-gateway/domain/ai-routing.types.js';
import { AiRoutingConfigService } from '../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';

export interface VisionEvalRecord {
  imageId: string;
  imagePath: string;
  speciesId?: string;
  expectedProfileId: string | null;
  expectedLabel?: string | null;
  split?: string;
  isOutOfCatalog?: boolean;
  sourceLabel?: string;
  note?: string;
}

export interface VisionEvalRow {
  record: VisionEvalRecord;
  result?: VisionAnalysisResult;
  latencyMs: number;
  error?: string;
}

export interface VisionEvalMetrics {
  total: number;
  inCatalog: number;
  outOfCatalog: number;
  top1Correct: number;
  top1Rate: number;
  top3Correct: number;
  top3Rate: number;
  abstained: number;
  abstentionRate: number;
  outOfCatalogAbstained: number;
  outOfCatalogAbstentionRate: number;
  falseSafeCount: number;
  falseSafeRate: number;
  errors: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
}

export interface VisionEvalReport {
  generatedAt: string;
  dataset: {
    manifestPath: string;
    imageRoot: string;
    splits: string[];
    totalRows: number;
  };
  model: {
    modelVersion: string;
    modelPath: string;
    labelsPath: string;
    modelChecksumSha256: string;
    modelSizeBytes: number;
    outputType: OnnxOutputType;
    inputSize: number;
    thresholds: ProviderVisionThresholds;
  };
  metrics: VisionEvalMetrics;
  runtime: {
    nodeVersion: string;
    rssBytes: number;
  };
  rows: Array<{
    imageId: string;
    imagePath: string;
    expectedProfileId: string | null;
    isOutOfCatalog: boolean;
    predictedProfileId: string | null;
    confidence: number | null;
    candidates: Array<{
      profileId?: string;
      label: string;
      confidence: number;
    }>;
    abstained: boolean;
    top1: boolean;
    top3: boolean;
    latencyMs: number;
    error?: string;
  }>;
}

const DEFAULT_THRESHOLDS: ProviderVisionThresholds = {
  high: 0.75,
  medium: 0.45,
};

export function parseVisionEvalManifest(content: string): VisionEvalRecord[] {
  const rows: VisionEvalRecord[] = [];
  for (const [index, line] of content.split(/\r?\n/).entries()) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let raw: unknown;
    try {
      raw = JSON.parse(trimmed);
    } catch {
      throw new Error(`manifest dòng ${index + 1}: JSON không hợp lệ.`);
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`manifest dòng ${index + 1}: record phải là object.`);
    }
    const record = raw as Record<string, unknown>;
    const imageId =
      typeof record.imageId === 'string' ? record.imageId.trim() : '';
    const imagePath =
      typeof record.imagePath === 'string' ? record.imagePath.trim() : '';
    if (!imageId || !imagePath) {
      throw new Error(`manifest dòng ${index + 1}: thiếu imageId/imagePath.`);
    }
    const expectedProfileId =
      typeof record.expectedProfileId === 'string' &&
      record.expectedProfileId.trim()
        ? record.expectedProfileId.trim()
        : null;
    const isOutOfCatalog =
      record.isOutOfCatalog === true || expectedProfileId === null;
    rows.push({
      imageId,
      imagePath,
      speciesId:
        typeof record.speciesId === 'string' ? record.speciesId : undefined,
      expectedProfileId: isOutOfCatalog ? null : expectedProfileId,
      expectedLabel:
        typeof record.expectedLabel === 'string' ? record.expectedLabel : null,
      split: typeof record.split === 'string' ? record.split : undefined,
      isOutOfCatalog,
      sourceLabel:
        typeof record.sourceLabel === 'string' ? record.sourceLabel : undefined,
      note: typeof record.note === 'string' ? record.note : undefined,
    });
  }
  if (rows.length === 0) {
    throw new Error('Manifest không có record nào.');
  }
  return rows;
}

export function loadVisionEvalCatalog(content: string): VisionCatalogEntry[] {
  const parsed: unknown = JSON.parse(content);
  if (!Array.isArray(parsed)) {
    throw new Error('catalog phải là JSON array.');
  }
  return parsed.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`catalog[${index}] phải là object.`);
    }
    const record = entry as Record<string, unknown>;
    const profileId =
      typeof record.profileId === 'string' ? record.profileId.trim() : '';
    const label = typeof record.label === 'string' ? record.label.trim() : '';
    if (!profileId || !label) {
      throw new Error(`catalog[${index}] thiếu profileId/label.`);
    }
    const symptomTags = Array.isArray(record.symptomTags)
      ? record.symptomTags.filter(
          (item): item is string => typeof item === 'string',
        )
      : undefined;
    return { profileId, label, ...(symptomTags ? { symptomTags } : {}) };
  });
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Number((sorted[index] ?? 0).toFixed(2));
}

function isAbstained(result: VisionAnalysisResult | undefined): boolean {
  return (
    !result ||
    result.needsRetake === true ||
    result.candidates.length === 0 ||
    result.providerAvailable === false
  );
}

export function summarizeVisionEval(rows: VisionEvalRow[]): VisionEvalMetrics {
  const inCatalogRows = rows.filter(
    (row) => row.record.expectedProfileId !== null,
  );
  const outOfCatalogRows = rows.filter(
    (row) => row.record.expectedProfileId === null,
  );
  let top1Correct = 0;
  let top3Correct = 0;
  let abstained = 0;
  for (const row of inCatalogRows) {
    if (row.error || isAbstained(row.result)) {
      abstained += 1;
      continue;
    }
    const expected = row.record.expectedProfileId;
    const candidates = row.result?.candidates ?? [];
    const ids = candidates.slice(0, 3).map((item) => item.profileId);
    if (candidates[0]?.profileId === expected) top1Correct += 1;
    if (expected && ids.includes(expected)) top3Correct += 1;
  }
  let outOfCatalogAbstained = 0;
  let falseSafeCount = 0;
  for (const row of outOfCatalogRows) {
    if (isAbstained(row.result)) {
      outOfCatalogAbstained += 1;
    } else {
      falseSafeCount += 1;
    }
  }
  const latencies = rows.map((row) => row.latencyMs);
  const inCatalogCount = inCatalogRows.length;
  const outOfCatalogCount = outOfCatalogRows.length;
  return {
    total: rows.length,
    inCatalog: inCatalogCount,
    outOfCatalog: outOfCatalogCount,
    top1Correct,
    top1Rate: inCatalogCount ? top1Correct / inCatalogCount : 0,
    top3Correct,
    top3Rate: inCatalogCount ? top3Correct / inCatalogCount : 0,
    abstained,
    abstentionRate: inCatalogCount ? abstained / inCatalogCount : 0,
    outOfCatalogAbstained,
    outOfCatalogAbstentionRate: outOfCatalogCount
      ? outOfCatalogAbstained / outOfCatalogCount
      : 0,
    falseSafeCount,
    falseSafeRate: outOfCatalogCount ? falseSafeCount / outOfCatalogCount : 0,
    errors: rows.filter((row) => Boolean(row.error)).length,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
  };
}

export interface RunVisionEvalOptions {
  manifestPath: string;
  imageRoot: string;
  modelPath: string;
  labelsPath: string;
  modelChecksumSha256: string;
  modelVersion: string;
  catalog: VisionCatalogEntry[];
  /** Lọc theo split (ví dụ ['test']); bỏ trống = toàn bộ manifest. */
  splits?: string[];
  outputType?: OnnxOutputType;
  inputSize?: number;
  thresholds?: ProviderVisionThresholds;
}

function mimeForPath(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

/** Chạy manifest qua route `diagnosis.vision` với ONNX provider thật. */
export async function runVisionEval(
  options: RunVisionEvalOptions,
): Promise<VisionEvalReport> {
  const allRecords = parseVisionEvalManifest(
    readFileSync(options.manifestPath, 'utf8'),
  );
  const splits = (options.splits ?? []).filter((split) => split.length > 0);
  const records =
    splits.length > 0
      ? allRecords.filter(
          (record) => record.split && splits.includes(record.split),
        )
      : allRecords;
  if (records.length === 0) {
    throw new Error(`Không có record nào khớp split: ${splits.join(', ')}`);
  }
  const outputType = options.outputType ?? 'probabilities';
  const inputSize = options.inputSize ?? 224;
  const thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;
  const routing = {
    providers: [
      {
        id: 'onnx-eval',
        kind: 'onnx',
        modelPathEnv: 'VISION_EVAL_MODEL_PATH',
        labelsPathEnv: 'VISION_EVAL_LABELS_PATH',
        modelChecksumSha256: options.modelChecksumSha256,
        model: options.modelVersion,
        capabilities: ['vision.analyze'],
        thresholds,
        preprocessVersion: 'onnx-vision.v1',
        outputType,
        inputSize,
        maxConcurrency: 1,
        maxQueueSize: 4,
        limits: { timeoutMs: 120_000, maxRetries: 0 },
      },
    ],
    routes: { 'diagnosis.vision': { primary: 'onnx-eval' } },
  };
  const config = new ConfigService({
    VISION_EVAL_MODEL_PATH: options.modelPath,
    VISION_EVAL_LABELS_PATH: options.labelsPath,
    AI_ROUTING_JSON: JSON.stringify(routing),
  });
  const routingConfig = new AiRoutingConfigService(config);
  const registry = new ProviderRegistry(config, routingConfig);
  const callLogs = {
    record: async () => undefined,
  } as unknown as AiCallLogService;
  const router = new ModelRouterService(registry, callLogs, routingConfig);
  const gateway = new AiGatewayService(router);
  await registry.onModuleInit();
  const rows: VisionEvalRow[] = [];
  try {
    for (const record of records) {
      const startedAt = performance.now();
      const filePath = resolve(options.imageRoot, record.imagePath);
      try {
        const data = readFileSync(filePath);
        const result = await gateway.analyze({
          images: [
            {
              mediaId: record.imageId,
              mime: mimeForPath(filePath),
              data,
            },
          ],
          domain: 'CROP',
          ...(record.speciesId ? { speciesId: record.speciesId } : {}),
          catalog: options.catalog,
        });
        rows.push({
          record,
          result,
          latencyMs: Number((performance.now() - startedAt).toFixed(2)),
        });
      } catch (error) {
        rows.push({
          record,
          latencyMs: Number((performance.now() - startedAt).toFixed(2)),
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  } finally {
    await registry.onModuleDestroy();
  }
  const metrics = summarizeVisionEval(rows);
  const reportRows = rows.map((row) => {
    const result = row.result;
    const candidates = result?.candidates ?? [];
    const expected = row.record.expectedProfileId;
    const top1 = Boolean(
      expected && !row.error && candidates[0]?.profileId === expected,
    );
    const top3 = Boolean(
      expected &&
        !row.error &&
        candidates
          .slice(0, 3)
          .some((candidate) => candidate.profileId === expected),
    );
    return {
      imageId: row.record.imageId,
      imagePath: row.record.imagePath,
      expectedProfileId: expected,
      isOutOfCatalog: row.record.isOutOfCatalog === true,
      predictedProfileId: candidates[0]?.profileId ?? null,
      confidence: candidates[0]?.confidence ?? null,
      candidates: candidates.map((candidate) => ({
        profileId: candidate.profileId,
        label: candidate.label,
        confidence: candidate.confidence,
      })),
      abstained: isAbstained(result),
      top1,
      top3,
      latencyMs: row.latencyMs,
      ...(row.error ? { error: row.error } : {}),
    };
  });
  return {
    generatedAt: new Date().toISOString(),
    dataset: {
      manifestPath: options.manifestPath,
      imageRoot: options.imageRoot,
      splits: splits.length > 0 ? splits : ['all'],
      totalRows: records.length,
    },
    model: {
      modelVersion: options.modelVersion,
      modelPath: options.modelPath,
      labelsPath: options.labelsPath,
      modelChecksumSha256: options.modelChecksumSha256,
      modelSizeBytes: statSync(options.modelPath).size,
      outputType,
      inputSize,
      thresholds,
    },
    metrics,
    runtime: {
      nodeVersion: process.version,
      rssBytes: process.memoryUsage().rss,
    },
    rows: reportRows,
  };
}
