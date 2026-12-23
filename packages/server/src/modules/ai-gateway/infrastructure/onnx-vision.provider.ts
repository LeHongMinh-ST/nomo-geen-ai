import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  DomainError,
  serviceUnavailable,
} from '../../../shared/errors/domain-error.js';
import type {
  VisionAnalysisInput,
  VisionAnalysisResult,
  VisionAnalyzerPort,
  VisionCandidate,
} from '../domain/ai.ports.js';
import {
  ONNX_OUTPUT_TYPES,
  ONNX_PREPROCESS_VERSIONS,
  type OnnxOutputType,
  type OnnxPreprocessVersion,
  type ProviderProfile,
  type ProviderVisionThresholds,
} from '../domain/ai-routing.types.js';
import { readConfiguredEnv } from './config/env-value.util.js';
import { preprocessVisionImage } from './onnx-image.preprocess.js';
import {
  DEFAULT_ONNX_MAX_QUEUE_SIZE,
  type OnnxInferenceRuntime,
  type OnnxModelInfo,
  OnnxWorkerRuntime,
} from './onnx-inference.runtime.js';

export const DEFAULT_ONNX_THRESHOLDS: ProviderVisionThresholds = {
  high: 0.75,
  medium: 0.45,
};
export const DEFAULT_ONNX_PREPROCESS_VERSION: OnnxPreprocessVersion =
  'onnx-vision.v1';
export const DEFAULT_ONNX_OUTPUT_TYPE: OnnxOutputType = 'probabilities';
export const DEFAULT_ONNX_INPUT_SIZE = 224;
export const DEFAULT_ONNX_MAX_CONCURRENCY = 1;
const MODEL_SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

const labelEntrySchema = z
  .object({
    profileId: z.string().min(1),
    observedSymptoms: z.array(z.string().min(1)).optional(),
  })
  .strict();

const labelsFileSchema = z
  .array(labelEntrySchema)
  .min(2, 'labels.json phải có ít nhất 2 lớp.')
  .superRefine((entries, ctx) => {
    const seenProfileIds = new Set<string>();
    for (const [index, entry] of entries.entries()) {
      if (seenProfileIds.has(entry.profileId)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'profileId'],
          message: `profileId bị trùng trong labels.json: ${entry.profileId}`,
        });
      }
      seenProfileIds.add(entry.profileId);
    }
  });

type OnnxVisionLabel = z.infer<typeof labelEntrySchema>;

type AnalyzeOutcome =
  'SUCCESS' | 'NEEDS_RETAKE' | 'FAILED' | 'PROVIDER_UNAVAILABLE';

/**
 * Adapter vision self-host chạy model ONNX classifier cấp ảnh. Chỉ map output
 * index trong labels.json về profileId có trong catalog APPROVED được truyền vào;
 * không sinh candidate ngoài catalog, không trả khuyến cáo/liều thuốc.
 */
export class OnnxVisionProvider implements VisionAnalyzerPort {
  private readonly logger = new Logger(OnnxVisionProvider.name);
  private readonly profileId: string;
  private readonly modelVersion: string;
  private readonly promptVersion: string;
  private readonly outputType: OnnxOutputType;
  private readonly thresholds: ProviderVisionThresholds;
  private readonly inputSize: number;
  private readonly labels: OnnxVisionLabel[];
  private readonly runtime: OnnxInferenceRuntime;
  private readonly readyPromise: Promise<void>;

  constructor(
    config: ConfigService,
    profile: ProviderProfile,
    runtime?: OnnxInferenceRuntime,
  ) {
    this.profileId = profile.id;
    this.modelVersion = profile.model;
    const preprocessVersion =
      profile.preprocessVersion ?? DEFAULT_ONNX_PREPROCESS_VERSION;
    if (
      !(ONNX_PREPROCESS_VERSIONS as readonly string[]).includes(
        preprocessVersion,
      )
    ) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} dùng preprocessVersion không hỗ trợ: ${String(preprocessVersion)}.`,
      );
    }
    this.promptVersion = preprocessVersion;
    const outputType = profile.outputType ?? DEFAULT_ONNX_OUTPUT_TYPE;
    if (!(ONNX_OUTPUT_TYPES as readonly string[]).includes(outputType)) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} dùng outputType không hỗ trợ: ${String(outputType)}.`,
      );
    }
    this.outputType = outputType;
    this.thresholds = profile.thresholds ?? DEFAULT_ONNX_THRESHOLDS;
    this.inputSize = profile.inputSize ?? DEFAULT_ONNX_INPUT_SIZE;

    const modelPathEnv = profile.modelPathEnv;
    const labelsPathEnv = profile.labelsPathEnv;
    if (!modelPathEnv || !labelsPathEnv) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} thiếu modelPathEnv hoặc labelsPathEnv.`,
      );
    }
    const modelPathValue = readConfiguredEnv(config, modelPathEnv);
    const labelsPathValue = readConfiguredEnv(config, labelsPathEnv);
    if (!modelPathValue) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} thiếu biến môi trường ${modelPathEnv}.`,
      );
    }
    if (!labelsPathValue) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} thiếu biến môi trường ${labelsPathEnv}.`,
      );
    }

    const modelPath = resolve(modelPathValue);
    const labelsPath = resolve(labelsPathValue);
    if (!existsSync(modelPath) || !statSync(modelPath).isFile()) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} không tìm thấy model tại ${modelPath}.`,
      );
    }
    if (!existsSync(labelsPath) || !statSync(labelsPath).isFile()) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} không tìm thấy labels tại ${labelsPath}.`,
      );
    }

    const expectedChecksum = profile.modelChecksumSha256;
    if (!expectedChecksum || !MODEL_SHA256_HEX_PATTERN.test(expectedChecksum)) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} thiếu modelChecksumSha256 hợp lệ (64 ký tự hex thường).`,
      );
    }
    const actualChecksum = computeFileSha256(modelPath);
    if (actualChecksum !== expectedChecksum) {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} checksum model không khớp: mong đợi ${expectedChecksum}, nhận ${actualChecksum}.`,
      );
    }

    let parsedLabels: unknown;
    try {
      parsedLabels = JSON.parse(readFileSync(labelsPath, 'utf8'));
    } catch {
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Provider onnx ${profile.id} không đọc được labels JSON tại ${labelsPath}.`,
      );
    }
    const labels = labelsFileSchema.safeParse(parsedLabels);
    if (!labels.success) {
      const reason = labels.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');
      throw serviceUnavailable(
        'AI_PROVIDER_NOT_CONFIGURED',
        `Labels ONNX của provider ${profile.id} không hợp lệ: ${reason}`,
      );
    }
    this.labels = labels.data;

    this.runtime =
      runtime ??
      new OnnxWorkerRuntime({
        modelPath,
        maxConcurrency: profile.maxConcurrency ?? DEFAULT_ONNX_MAX_CONCURRENCY,
        maxQueueSize: profile.maxQueueSize ?? DEFAULT_ONNX_MAX_QUEUE_SIZE,
      });
    this.readyPromise = this.runtime
      .whenReady()
      .then((info) => {
        this.validateModelInfo(info);
      })
      .catch((error: unknown) => {
        void this.runtime.close();
        if (error instanceof DomainError) throw error;
        throw serviceUnavailable(
          'AI_PROVIDER_UNAVAILABLE',
          `Provider onnx ${profile.id} không load được model: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      });
    this.readyPromise.catch(() => undefined);
  }

  whenReady(): Promise<void> {
    return this.readyPromise;
  }

  close(): Promise<void> {
    return this.runtime.close();
  }

  async analyze(input: VisionAnalysisInput): Promise<VisionAnalysisResult> {
    const startedAt = Date.now();
    const imageCount = input.images.length;
    const totalBytes = input.images.reduce(
      (sum, image) => sum + image.data.length,
      0,
    );
    const baseMeta = {
      provider: 'onnx',
      providerId: this.profileId,
      modelVersion: this.modelVersion,
      promptVersion: this.promptVersion,
    };

    if (imageCount === 0) {
      this.logAnalyze(startedAt, imageCount, totalBytes, 'NEEDS_RETAKE', {
        retakeReason: 'NO_IMAGES',
      });
      return {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        retakeReason: 'NO_IMAGES',
        ...baseMeta,
      };
    }
    const catalog = input.catalog ?? [];
    if (catalog.length === 0) {
      this.logAnalyze(startedAt, imageCount, totalBytes, 'NEEDS_RETAKE', {
        retakeReason: 'NO_APPROVED_CATALOG',
      });
      return {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        retakeReason: 'NO_APPROVED_CATALOG',
        ...baseMeta,
      };
    }
    // Model chỉ biết vài loài nên ảnh loài khác vẫn bị ép vào bệnh của loài đó.
    if (!input.speciesId) {
      this.logAnalyze(startedAt, imageCount, totalBytes, 'NEEDS_RETAKE', {
        retakeReason: 'SPECIES_UNKNOWN',
      });
      return {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        retakeReason: 'SPECIES_UNKNOWN',
        ...baseMeta,
      };
    }

    try {
      await this.readyPromise;
    } catch {
      this.logAnalyze(
        startedAt,
        imageCount,
        totalBytes,
        'PROVIDER_UNAVAILABLE',
        {
          errorCode: 'AI_PROVIDER_UNAVAILABLE',
        },
      );
      return {
        candidates: [],
        providerAvailable: false,
        needsRetake: false,
        ...baseMeta,
      };
    }

    const validImages: Array<{ tensor: Float32Array; dims: number[] }> = [];
    const qualityFlags = new Set<string>();
    let invalidImages = 0;
    for (const image of input.images) {
      const preprocessed = await preprocessVisionImage(
        image.data,
        image.mime,
        this.inputSize,
      );
      if (!preprocessed.ok) {
        invalidImages += 1;
        continue;
      }
      validImages.push({
        tensor: preprocessed.tensor,
        dims: preprocessed.dims,
      });
      for (const flag of preprocessed.qualityFlags) qualityFlags.add(flag);
    }
    if (validImages.length === 0) {
      this.logAnalyze(startedAt, imageCount, totalBytes, 'NEEDS_RETAKE', {
        retakeReason: 'IMAGE_INVALID',
      });
      return {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        retakeReason: 'IMAGE_INVALID',
        ...baseMeta,
      };
    }
    if (invalidImages > 0) qualityFlags.add('PARTIAL_IMAGE_SET');

    let meanScores: Float32Array | undefined;
    try {
      for (const item of validImages) {
        const output = await this.runtime.run(item.tensor, item.dims);
        if (output.length !== this.labels.length) {
          throw new Error(
            `Model ONNX trả ${output.length} lớp nhưng labels.json có ${this.labels.length} lớp.`,
          );
        }
        const probabilities = scoresToProbabilities(output, this.outputType);
        if (!meanScores) meanScores = new Float32Array(probabilities.length);
        for (let index = 0; index < probabilities.length; index += 1) {
          meanScores[index] =
            (meanScores[index] ?? 0) +
            (probabilities[index] ?? 0) / validImages.length;
        }
      }
    } catch (error) {
      const errorCode =
        error instanceof DomainError ? error.code : 'AI_PROVIDER_FAILED';
      this.logAnalyze(startedAt, imageCount, totalBytes, 'FAILED', {
        errorCode,
      });
      if (error instanceof DomainError) throw error;
      throw serviceUnavailable(
        'AI_PROVIDER_FAILED',
        `Provider onnx ${this.profileId} inference thất bại: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const scores = meanScores ?? new Float32Array(this.labels.length);
    const catalogById = new Map(
      catalog.map((entry) => [entry.profileId, entry] as const),
    );
    const candidates: VisionCandidate[] = [];
    let matchedCatalogClass = false;
    for (let index = 0; index < this.labels.length; index += 1) {
      const label = this.labels[index];
      if (!label) continue;
      const catalogEntry = catalogById.get(label.profileId);
      if (!catalogEntry) continue;
      matchedCatalogClass = true;
      const confidence = clampProbability(scores[index] ?? 0);
      if (confidence < this.thresholds.medium) continue;
      const symptoms =
        label.observedSymptoms && label.observedSymptoms.length > 0
          ? label.observedSymptoms
          : (catalogEntry.symptomTags ?? []);
      const candidateFlags = new Set(qualityFlags);
      if (confidence < this.thresholds.high) {
        candidateFlags.add('MEDIUM_CONFIDENCE');
      }
      candidates.push({
        profileId: catalogEntry.profileId,
        label: catalogEntry.label,
        confidence,
        ...(symptoms.length > 0 ? { observedSymptoms: [...symptoms] } : {}),
        ...(candidateFlags.size > 0
          ? { qualityFlags: [...candidateFlags] }
          : {}),
      });
    }
    candidates.sort((left, right) => right.confidence - left.confidence);
    const topCandidates = candidates.slice(0, 3);
    if (topCandidates.length === 0) {
      const retakeReason = matchedCatalogClass
        ? 'LOW_CONFIDENCE'
        : 'NO_CATALOG_MATCH';
      this.logAnalyze(startedAt, imageCount, totalBytes, 'NEEDS_RETAKE', {
        retakeReason,
      });
      return {
        candidates: [],
        providerAvailable: true,
        needsRetake: true,
        retakeReason,
        ...baseMeta,
      };
    }

    this.logAnalyze(startedAt, imageCount, totalBytes, 'SUCCESS');
    return {
      candidates: topCandidates,
      providerAvailable: true,
      needsRetake: false,
      ...baseMeta,
    };
  }

  private validateModelInfo(info: OnnxModelInfo): void {
    if (info.inputDims.length !== 4) {
      throw new Error(
        `Model ONNX cần input 4 chiều [1,3,${this.inputSize},${this.inputSize}], nhận ${JSON.stringify(info.inputDims)}.`,
      );
    }
    const [batch, channels, height, width] = info.inputDims;
    if (typeof batch === 'number' && batch !== 1) {
      throw new Error(
        `Model ONNX chỉ hỗ trợ batch=1, nhận ${JSON.stringify(info.inputDims)}.`,
      );
    }
    if (typeof channels === 'number' && channels !== 3) {
      throw new Error(
        `Model ONNX cần 3 kênh RGB, nhận ${JSON.stringify(info.inputDims)}.`,
      );
    }
    for (const dim of [height, width]) {
      if (typeof dim === 'number' && dim !== this.inputSize) {
        throw new Error(
          `Model ONNX cần input ${this.inputSize}x${this.inputSize}, nhận ${JSON.stringify(info.inputDims)}.`,
        );
      }
    }
    if (info.outputDims.length !== 2) {
      throw new Error(
        `Model ONNX cần output shape tĩnh 2 chiều [1,C], nhận ${JSON.stringify(info.outputDims)}.`,
      );
    }
    const [outputBatch, outputClasses] = info.outputDims;
    if (typeof outputBatch !== 'number' || outputBatch !== 1) {
      throw new Error(
        `Model ONNX cần output shape tĩnh batch=1, nhận ${JSON.stringify(info.outputDims)}.`,
      );
    }
    if (typeof outputClasses !== 'number') {
      throw new Error(
        `Model ONNX cần output classes tĩnh khớp labels.json, nhận ${JSON.stringify(info.outputDims)}.`,
      );
    }
    if (outputClasses !== this.labels.length) {
      throw new Error(
        `Model ONNX có ${outputClasses} lớp nhưng labels.json có ${this.labels.length} lớp.`,
      );
    }
  }

  private logAnalyze(
    startedAt: number,
    imageCount: number,
    totalBytes: number,
    outcome: AnalyzeOutcome,
    extra: { retakeReason?: string; errorCode?: string } = {},
  ): void {
    this.logger.debug(
      JSON.stringify({
        event: 'onnx_vision.analyze',
        providerId: this.profileId,
        modelVersion: this.modelVersion,
        promptVersion: this.promptVersion,
        imageCount,
        totalBytes,
        latencyMs: Date.now() - startedAt,
        outcome,
        ...(extra.retakeReason ? { retakeReason: extra.retakeReason } : {}),
        ...(extra.errorCode ? { errorCode: extra.errorCode } : {}),
      }),
    );
  }
}

function clampProbability(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function computeFileSha256(filePath: string): string {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  const fd = openSync(filePath, 'r');
  try {
    let bytesRead = readSync(fd, buffer, 0, buffer.length, null);
    while (bytesRead > 0) {
      hash.update(buffer.subarray(0, bytesRead));
      bytesRead = readSync(fd, buffer, 0, buffer.length, null);
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest('hex');
}

function scoresToProbabilities(
  scores: Float32Array,
  outputType: OnnxOutputType,
): Float32Array {
  for (const value of scores) {
    if (!Number.isFinite(value)) {
      throw new Error('Model ONNX trả giá trị không hữu hạn.');
    }
  }
  if (outputType === 'logits') {
    let max = Number.NEGATIVE_INFINITY;
    for (const value of scores) {
      if (value > max) max = value;
    }
    let denominator = 0;
    const exponentials = new Float32Array(scores.length);
    for (let index = 0; index < scores.length; index += 1) {
      const value = Math.exp((scores[index] ?? 0) - max);
      exponentials[index] = value;
      denominator += value;
    }
    if (!Number.isFinite(denominator) || denominator <= 0) {
      throw new Error('Model ONNX trả output logits không hợp lệ.');
    }
    return exponentials.map((value) => value / denominator);
  }

  let sum = 0;
  for (const value of scores) {
    if (value < 0 || value > 1) {
      throw new Error(
        `Model ONNX cấu hình outputType=probabilities nhưng trả giá trị ngoài [0,1]: ${value}.`,
      );
    }
    sum += value;
  }
  if (sum < 0.95 || sum > 1.05) {
    throw new Error(
      `Model ONNX cấu hình outputType=probabilities nhưng tổng xác suất=${sum} ngoài [0.95,1.05].`,
    );
  }
  return scores.map((value) => value / sum);
}
