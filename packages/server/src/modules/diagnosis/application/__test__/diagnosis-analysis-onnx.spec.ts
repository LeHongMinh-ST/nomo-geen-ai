import { ConfigService } from '@nestjs/config';
import type { DiagnosisCase, PestDiseaseProfile } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AiCallLogService } from '../../../../platform/ai-gateway/application/ai-call-log.service.js';
import { AiGatewayService } from '../../../../platform/ai-gateway/application/ai-gateway.service.js';
import { ModelRouterService } from '../../../../platform/ai-gateway/application/model-router.service.js';
import type { ProviderRegistry } from '../../../../platform/ai-gateway/application/provider-registry.service.js';
import type { VisionAnalysisResult } from '../../../../platform/ai-gateway/domain/ai.ports.js';
import type { ProviderAdapter } from '../../../../platform/ai-gateway/domain/ai-provider.adapter.js';
import type { ProviderProfile } from '../../../../platform/ai-gateway/domain/ai-routing.types.js';
import type { AiRoutingConfigService } from '../../../../platform/ai-gateway/infrastructure/config/ai-routing.config.js';
import type { MediaService } from '../../../../platform/media-assets/application/media.service.js';
import { serviceUnavailable } from '../../../../shared/errors/domain-error.js';
import type { PestDiseaseService } from '../../../knowledge/application/pest-disease.service.js';
import type { DiagnosisRepository } from '../../domain/diagnosis.repository.js';
import type { DiagnosisSafetyReadPort } from '../../domain/diagnosis-safety.port.js';
import { ConfidencePolicyConfigService } from '../../infrastructure/confidence-policy.config.js';
import { DiagnosisAnalysisHandler } from '../diagnosis-analysis.handler.js';

const profile = {
  id: 'profile-1',
  version: 2,
  commonName: 'Sâu tơ',
  severity: 'MEDIUM',
  ipmSteps: [{ order: 1, kind: 'MANUAL', instruction: 'Bắt sâu thủ công' }],
} as unknown as PestDiseaseProfile;

const diagnosisCase = {
  id: 'case-1',
  householdId: 'household-1',
  status: 'ANALYZING',
  mediaIds: ['media-1'],
  subjectDomain: 'CROP',
  subjectRef: { speciesId: 'CROP_CABBAGE_SWEET' },
} as unknown as DiagnosisCase;

const onnxProfile: ProviderProfile = {
  id: 'onnx-vision',
  kind: 'onnx',
  model: 'onnx-effnet-v1',
  modelPathEnv: 'ONNX_MODEL_PATH',
  labelsPathEnv: 'ONNX_LABELS_PATH',
  capabilities: ['vision.analyze'],
  limits: { timeoutMs: 1_000 },
};

function onnxResult(
  overrides: Partial<VisionAnalysisResult> = {},
): VisionAnalysisResult {
  return {
    candidates: [],
    providerAvailable: true,
    needsRetake: false,
    modelVersion: 'onnx-effnet-v1',
    promptVersion: 'onnx-vision.v1',
    provider: 'onnx',
    providerId: 'onnx-vision',
    ...overrides,
  };
}

function makeOnnxHandler(options: {
  result?: VisionAnalysisResult;
  error?: Error;
  quota?: { refund: ReturnType<typeof vi.fn> };
}) {
  const analyze = options.error
    ? vi.fn().mockRejectedValue(options.error)
    : vi.fn().mockResolvedValue(options.result ?? onnxResult());
  const adapter: ProviderAdapter = { analyze };
  const registry = {
    get: vi.fn((id: string) =>
      id === onnxProfile.id ? { profile: onnxProfile, adapter } : undefined,
    ),
  } as unknown as ProviderRegistry;
  const callLogs = {
    record: vi.fn().mockResolvedValue(undefined),
  } as unknown as AiCallLogService;
  const routingConfig = {
    routing: {
      providers: [onnxProfile],
      routes: { 'diagnosis.vision': { primary: onnxProfile.id } },
    },
  } as unknown as AiRoutingConfigService;
  const router = new ModelRouterService(registry, callLogs, routingConfig);
  const gateway = new AiGatewayService(router);

  const repo = {
    findCaseById: vi.fn().mockResolvedValue(diagnosisCase),
    completeCase: vi.fn().mockResolvedValue(diagnosisCase),
    setStatus: vi.fn().mockResolvedValue(diagnosisCase),
  } as unknown as DiagnosisRepository;
  const media = {
    readForHousehold: vi.fn().mockResolvedValue({
      asset: { mime: 'image/jpeg' },
      data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    }),
  } as unknown as MediaService;
  const knowledge = {
    listApprovedProfiles: vi.fn().mockResolvedValue([profile]),
  } as unknown as PestDiseaseService;
  const prisma = {
    $transaction: vi.fn(
      async (callback: (client: unknown) => Promise<unknown>) => callback({}),
    ),
  } as unknown as ConstructorParameters<typeof DiagnosisAnalysisHandler>[4];
  const outbox = {
    add: vi.fn().mockResolvedValue(undefined),
  } as unknown as ConstructorParameters<typeof DiagnosisAnalysisHandler>[5];
  const handlers = {
    register: vi.fn(),
  } as unknown as ConstructorParameters<typeof DiagnosisAnalysisHandler>[6];
  const safety = {
    getHarvestSafety: vi.fn().mockResolvedValue({
      harvestWindowKnown: false,
      verdict: 'B',
      dataCompleteness: 0,
      policyVersion: 'safety.test.v1',
    }),
  } as unknown as DiagnosisSafetyReadPort;
  const policy = new ConfidencePolicyConfigService(new ConfigService({}));
  const handler = new DiagnosisAnalysisHandler(
    repo,
    media,
    knowledge,
    gateway,
    prisma,
    outbox,
    handlers,
    policy,
    safety,
    options.quota,
  );
  return { handler, repo, outbox, analyze, callLogs };
}

describe('DiagnosisAnalysisHandler with ONNX vision stub (#93)', () => {
  it('completes when onnx returns a catalog candidate and drops out-of-catalog ones', async () => {
    const { handler, repo, analyze, callLogs } = makeOnnxHandler({
      result: onnxResult({
        candidates: [
          {
            profileId: profile.id,
            label: profile.commonName,
            confidence: 0.9,
            observedSymptoms: ['lỗ trên lá'],
          },
          {
            profileId: 'profile-404',
            label: 'Bệnh ngoài catalog',
            confidence: 0.99,
          },
        ],
      }),
    });

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(analyze).toHaveBeenCalledWith(
      expect.objectContaining({
        catalog: [{ profileId: profile.id, label: profile.commonName }],
        speciesId: 'CROP_CABBAGE_SWEET',
        domain: 'CROP',
      }),
      { householdId: 'household-1', diagnosisCaseId: 'case-1' },
    );
    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'COMPLETED',
        modelVersion: 'onnx-effnet-v1',
        policyVersion: 'confidence.mvp1.1',
        candidates: [
          expect.objectContaining({
            profileId: profile.id,
            confidence: 0.9,
            chemicalAllowed: false,
          }),
        ],
      }),
      expect.anything(),
    );
    expect(vi.mocked(callLogs.record).mock.calls[0]?.[0]).toMatchObject({
      useCase: 'diagnosis.vision',
      provider: 'onnx-vision',
      model: 'onnx-effnet-v1',
      status: 'SUCCESS',
    });
  });

  it('marks NEEDS_RETAKE when onnx abstains (needsRetake=true)', async () => {
    const { handler, repo, outbox } = makeOnnxHandler({
      result: onnxResult({
        needsRetake: true,
        retakeReason: 'LOW_CONFIDENCE',
      }),
    });

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({
        status: 'NEEDS_RETAKE',
        modelVersion: 'onnx-effnet-v1',
        candidates: [],
      }),
      expect.anything(),
    );
    expect(outbox.add).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'diagnosis.completed',
        payload: expect.objectContaining({ status: 'NEEDS_RETAKE' }),
      }),
    );
  });

  it('marks FAILED/VISION_PROVIDER_UNAVAILABLE when onnx reports providerAvailable=false', async () => {
    const { handler, repo, outbox } = makeOnnxHandler({
      result: onnxResult({ providerAvailable: false, needsRetake: false }),
    });

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(repo.completeCase).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
    expect(repo.setStatus).toHaveBeenCalledWith(
      'case-1',
      'FAILED',
      'VISION_PROVIDER_UNAVAILABLE',
      expect.anything(),
    );
  });

  it('refunds the scan charge in the same transaction when analysis needs a retake', async () => {
    const quota = { refund: vi.fn().mockResolvedValue(undefined) };
    const { handler, repo } = makeOnnxHandler({
      result: onnxResult({ needsRetake: true }),
      quota,
    });
    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });
    expect(quota.refund).toHaveBeenCalledWith(
      'SCAN',
      'case-1',
      expect.anything(),
    );
    const tx = quota.refund.mock.calls[0]?.[2];
    expect(repo.completeCase).toHaveBeenCalledWith(
      'case-1',
      expect.objectContaining({ status: 'NEEDS_RETAKE' }),
      tx,
    );
  });

  it('refunds the scan charge in the same transaction when analysis fails', async () => {
    const quota = { refund: vi.fn().mockResolvedValue(undefined) };
    const { handler, repo } = makeOnnxHandler({
      result: onnxResult({ providerAvailable: false }),
      quota,
    });
    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });
    expect(quota.refund).toHaveBeenCalledWith(
      'SCAN',
      'case-1',
      expect.anything(),
    );
    const tx = quota.refund.mock.calls[0]?.[2];
    expect(repo.setStatus).toHaveBeenCalledWith(
      'case-1',
      'FAILED',
      'VISION_PROVIDER_UNAVAILABLE',
      tx,
    );
  });

  it('marks FAILED/AI_PROVIDER_FAILED when onnx inference throws and no fallback exists', async () => {
    const { handler, repo, outbox } = makeOnnxHandler({
      error: serviceUnavailable('AI_PROVIDER_FAILED', 'onnx down'),
    });

    await handler.handle({
      aggregateId: 'case-1',
      householdId: 'household-1',
      payload: {},
    });

    expect(repo.completeCase).not.toHaveBeenCalled();
    expect(outbox.add).not.toHaveBeenCalled();
    expect(repo.setStatus).toHaveBeenCalledWith(
      'case-1',
      'FAILED',
      'AI_PROVIDER_FAILED',
      expect.anything(),
    );
  });
});
