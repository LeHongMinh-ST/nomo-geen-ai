import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  VisionAnalysisInput,
  VisionAnalysisResult,
} from '../../domain/ai.ports.js';
import type { ProviderProfile } from '../../domain/ai-routing.types.js';
import type { OnnxInferenceRuntime } from '../onnx-inference.runtime.js';
import {
  DEFAULT_ONNX_PREPROCESS_VERSION,
  OnnxVisionProvider,
} from '../onnx-vision.provider.js';
import {
  createOnnxFixture,
  createTestJpeg,
  createTestPng,
  type OnnxFixture,
  type OnnxFixtureLabel,
} from './onnx-test-fixture.js';

const labels: OnnxFixtureLabel[] = [
  { profileId: 'profile-1', observedSymptoms: ['lỗ trên lá'] },
  { profileId: 'profile-2' },
  { profileId: 'profile-3' },
  { profileId: 'profile-out' },
];

const catalog = [
  { profileId: 'profile-1', label: 'Sâu tơ', symptomTags: ['phân sâu'] },
  { profileId: 'profile-2', label: 'Bọ phấn', symptomTags: ['phấn trắng'] },
  { profileId: 'profile-3', label: 'Bệnh thán thư' },
];

const fixtures: OnnxFixture[] = [];
const providers: OnnxVisionProvider[] = [];
let pngImage: Buffer;
let jpegImage: Buffer;

beforeAll(async () => {
  pngImage = await createTestPng(64, 64);
  jpegImage = await createTestJpeg(64, 64);
});

afterEach(async () => {
  await Promise.all(providers.map((provider) => provider.close()));
  providers.length = 0;
  for (const fixture of fixtures) fixture.cleanup();
  fixtures.length = 0;
  vi.restoreAllMocks();
});

function trackFixture(fixture: OnnxFixture): OnnxFixture {
  fixtures.push(fixture);
  return fixture;
}

function makeProfile(
  fixture: OnnxFixture,
  overrides: Partial<ProviderProfile> = {},
): ProviderProfile {
  return {
    id: 'onnx-main',
    kind: 'onnx',
    model: 'onnx-effnet-v1',
    modelPathEnv: 'ONNX_MODEL_PATH',
    labelsPathEnv: 'ONNX_LABELS_PATH',
    modelChecksumSha256: fixture.modelChecksumSha256,
    capabilities: ['vision.analyze'],
    inputSize: 32,
    limits: { timeoutMs: 5_000 },
    ...overrides,
  };
}

function makeConfig(
  fixture: OnnxFixture | undefined,
  overrides: Record<string, unknown> = {},
): ConfigService {
  return new ConfigService({
    ...(fixture
      ? {
          ONNX_MODEL_PATH: fixture.modelPath,
          ONNX_LABELS_PATH: fixture.labelsPath,
        }
      : {}),
    ...overrides,
  });
}

function makeProvider(
  scores: number[],
  options: {
    labelEntries?: OnnxFixtureLabel[];
    profile?: Partial<ProviderProfile>;
    configOverrides?: Record<string, unknown>;
    runtime?: OnnxInferenceRuntime;
    outputDims?: Array<number | string>;
  } = {},
): { provider: OnnxVisionProvider; fixture: OnnxFixture } {
  const fixture = trackFixture(
    createOnnxFixture({
      scores,
      labels: options.labelEntries ?? labels,
      inputSize: 32,
      outputDims: options.outputDims,
    }),
  );
  const provider = new OnnxVisionProvider(
    makeConfig(fixture, options.configOverrides),
    makeProfile(fixture, options.profile),
    options.runtime,
  );
  providers.push(provider);
  return { provider, fixture };
}

function visionInput(
  images: VisionAnalysisInput['images'],
  entries = catalog,
): VisionAnalysisInput {
  return {
    images,
    speciesId: 'CROP_CABBAGE_SWEET',
    domain: 'CROP',
    catalog: entries,
  };
}

describe('OnnxVisionProvider', () => {
  it('maps output index to APPROVED catalog profile, sorts and drops out-of-catalog', async () => {
    const { provider } = makeProvider([0.52, 0.3, 0.12, 0.06], {
      profile: { thresholds: { high: 0.75, medium: 0.1 } },
      labelEntries: [
        { profileId: 'profile-1', observedSymptoms: ['lỗ trên lá'] },
        { profileId: 'profile-out' },
        { profileId: 'profile-2' },
        { profileId: 'profile-3' },
      ],
    });

    const result = await provider.analyze(
      visionInput([
        { mediaId: 'media-1', mime: 'image/png', data: pngImage },
        { mediaId: 'media-2', mime: 'image/jpeg', data: jpegImage },
      ]),
    );

    expect(result).toMatchObject({
      providerAvailable: true,
      needsRetake: false,
      modelVersion: 'onnx-effnet-v1',
      promptVersion: DEFAULT_ONNX_PREPROCESS_VERSION,
      provider: 'onnx',
      providerId: 'onnx-main',
    });
    expect(result.candidates.map((candidate) => candidate.profileId)).toEqual([
      'profile-1',
      'profile-2',
    ]);
    expect(result.candidates[0]).toMatchObject({
      label: 'Sâu tơ',
      observedSymptoms: ['lỗ trên lá'],
    });
    expect(result.candidates[1]).toMatchObject({
      label: 'Bọ phấn',
      observedSymptoms: ['phấn trắng'],
    });
    expect(result.candidates[0]?.confidence).toBeCloseTo(0.52, 4);
    expect(result.candidates[1]?.confidence).toBeCloseTo(0.12, 4);
    expect(result.candidates[0]?.qualityFlags).toContain('MEDIUM_CONFIDENCE');
    expect(result.candidates[0]?.qualityFlags).not.toContain('LOW_RESOLUTION');
    expect(
      result.candidates.some(
        (candidate) => candidate.profileId === 'profile-out',
      ),
    ).toBe(false);
  });

  it('returns needsRetake when catalog matches are below the medium threshold', async () => {
    const { provider } = makeProvider([0.2, 0.15, 0.1, 0.55]);

    const result = await provider.analyze(
      visionInput([{ mediaId: 'media-1', mime: 'image/png', data: pngImage }]),
    );

    expect(result).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'LOW_CONFIDENCE',
      candidates: [],
      modelVersion: 'onnx-effnet-v1',
    });
  });

  it('does not guess when nobody said which crop is in the photo', async () => {
    const { provider } = makeProvider([0.95, 0.03, 0.01, 0.01]);
    const { speciesId: _speciesId, ...input } = visionInput([
      { mediaId: 'media-1', mime: 'image/png', data: pngImage },
    ]);

    expect(await provider.analyze(input)).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'SPECIES_UNKNOWN',
      candidates: [],
    });
  });

  it('returns needsRetake when no model class maps into the passed catalog', async () => {
    const { provider } = makeProvider([0.2, 0.15, 0.1, 0.55], {
      labelEntries: [
        { profileId: 'other-1' },
        { profileId: 'other-2' },
        { profileId: 'other-3' },
        { profileId: 'other-4' },
      ],
    });

    const result = await provider.analyze(
      visionInput([{ mediaId: 'media-1', mime: 'image/png', data: pngImage }]),
    );

    expect(result).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'NO_CATALOG_MATCH',
      candidates: [],
    });
  });

  it('applies softmax when configured outputType=logits', async () => {
    const { provider } = makeProvider([3, 0, 0, 0], {
      profile: { outputType: 'logits' },
    });

    const result = await provider.analyze(
      visionInput([{ mediaId: 'media-1', mime: 'image/png', data: pngImage }]),
    );

    expect(result.providerAvailable).toBe(true);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      profileId: 'profile-1',
      label: 'Sâu tơ',
    });
    expect(result.candidates[0]?.confidence).toBeCloseTo(0.87, 3);
    expect(result.candidates[0]?.qualityFlags).toBeUndefined();
  });

  it('uses configured outputType=probabilities and rejects zero-sum output instead of guessing logits', async () => {
    const { provider } = makeProvider([0, 0], {
      labelEntries: [{ profileId: 'profile-1' }, { profileId: 'profile-2' }],
      profile: { outputType: 'probabilities' },
    });

    await expect(
      provider.analyze(
        visionInput([
          { mediaId: 'media-1', mime: 'image/png', data: pngImage },
        ]),
      ),
    ).rejects.toThrow(/outputType=probabilities/);
  });

  it('rejects out-of-range probability output instead of guessing softmax', async () => {
    const { provider } = makeProvider([3, 0, 0, 0], {
      profile: { outputType: 'probabilities' },
    });

    await expect(
      provider.analyze(
        visionInput([
          { mediaId: 'media-1', mime: 'image/png', data: pngImage },
        ]),
      ),
    ).rejects.toThrow(/outputType=probabilities/);
  });

  it('returns needsRetake for corrupt image, bad MIME and top-level non-image MIME', async () => {
    const { provider } = makeProvider([0.9, 0.05, 0.03, 0.02]);

    const corrupt = await provider.analyze(
      visionInput([
        {
          mediaId: 'media-1',
          mime: 'image/jpeg',
          data: Buffer.from('not-an-image'),
        },
      ]),
    );
    expect(corrupt).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'IMAGE_INVALID',
      candidates: [],
    });

    const badMime = await provider.analyze(
      visionInput([
        { mediaId: 'media-2', mime: 'application/pdf', data: pngImage },
      ]),
    );
    expect(badMime).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'IMAGE_INVALID',
    });

    const mismatchedMime = await provider.analyze(
      visionInput([{ mediaId: 'media-3', mime: 'image/jpeg', data: pngImage }]),
    );
    expect(mismatchedMime).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'IMAGE_INVALID',
    });
  });

  it('analyzes a mix of valid and invalid images with PARTIAL_IMAGE_SET flag', async () => {
    const { provider } = makeProvider([0.9, 0.05, 0.03, 0.02]);

    const result = await provider.analyze(
      visionInput([
        { mediaId: 'media-1', mime: 'image/png', data: pngImage },
        {
          mediaId: 'media-2',
          mime: 'image/jpeg',
          data: Buffer.from('broken'),
        },
      ]),
    );

    expect(result.providerAvailable).toBe(true);
    expect(result.needsRetake).toBe(false);
    expect(result.candidates[0]).toMatchObject({
      profileId: 'profile-1',
      qualityFlags: ['PARTIAL_IMAGE_SET'],
    });
  });

  it('flags LOW_RESOLUTION when source image is smaller than inputSize', async () => {
    const sizedFixture = trackFixture(
      createOnnxFixture({
        scores: [0.9, 0.05, 0.03, 0.02],
        labels,
        inputSize: 64,
      }),
    );
    const sizedProvider = new OnnxVisionProvider(
      makeConfig(sizedFixture),
      makeProfile(sizedFixture, { inputSize: 64 }),
    );
    providers.push(sizedProvider);
    const smallImage = await createTestPng(16, 16);

    const result = await sizedProvider.analyze(
      visionInput([
        { mediaId: 'media-1', mime: 'image/png', data: smallImage },
      ]),
    );

    expect(result.candidates[0]?.qualityFlags).toContain('LOW_RESOLUTION');
  });

  it('returns providerAvailable=false when the ONNX runtime failed to start', async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const run = vi.fn();
    const runtime: OnnxInferenceRuntime = {
      whenReady: vi.fn().mockRejectedValue(new Error('model load failed')),
      run,
      close,
    };
    const { provider } = makeProvider([0.9, 0.05, 0.03, 0.02], { runtime });

    const result = await provider.analyze(
      visionInput([{ mediaId: 'media-1', mime: 'image/png', data: pngImage }]),
    );

    expect(result).toMatchObject({
      providerAvailable: false,
      needsRetake: false,
      candidates: [],
      provider: 'onnx',
      modelVersion: 'onnx-effnet-v1',
    });
    expect(run).not.toHaveBeenCalled();
  });

  it('throws AI_PROVIDER_FAILED when inference fails at runtime', async () => {
    const runtime: OnnxInferenceRuntime = {
      whenReady: vi.fn().mockResolvedValue({
        inputName: 'input',
        outputName: 'probs',
        inputDims: [1, 3, 32, 32],
        outputDims: [1, 4],
      }),
      run: vi.fn().mockRejectedValue(new Error('onnx session error')),
      close: vi.fn().mockResolvedValue(undefined),
    };
    const { provider } = makeProvider([0.9, 0.05, 0.03, 0.02], { runtime });

    await expect(
      provider.analyze(
        visionInput([
          { mediaId: 'media-1', mime: 'image/png', data: pngImage },
        ]),
      ),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_FAILED', httpStatus: 503 });
  });

  it('logs only metadata (no raw image bytes or labels)', async () => {
    const debug = vi
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    const { provider } = makeProvider([0.9, 0.05, 0.03, 0.02]);

    await provider.analyze(
      visionInput([{ mediaId: 'media-1', mime: 'image/png', data: pngImage }]),
    );

    const line = debug.mock.calls
      .map((call) => String(call[0]))
      .find((message) => message.includes('onnx_vision.analyze'));
    expect(line).toBeTruthy();
    const meta = JSON.parse(line ?? '{}') as Record<string, unknown>;
    expect(meta).toMatchObject({
      event: 'onnx_vision.analyze',
      providerId: 'onnx-main',
      modelVersion: 'onnx-effnet-v1',
      promptVersion: 'onnx-vision.v1',
      imageCount: 1,
      totalBytes: pngImage.length,
      outcome: 'SUCCESS',
    });
    expect(typeof meta.latencyMs).toBe('number');
    expect(line).not.toContain('base64');
    expect(line).not.toContain('data:image');
    expect(line).not.toContain('profile-1');
  });

  it('fails fast at construction when env, artifact, checksum or config are missing/invalid', () => {
    const fixture = trackFixture(
      createOnnxFixture({
        scores: [0.9, 0.05, 0.03, 0.02],
        labels,
        inputSize: 32,
      }),
    );

    expect(
      () => new OnnxVisionProvider(makeConfig(undefined), makeProfile(fixture)),
    ).toThrow(/ONNX_MODEL_PATH/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture, { ONNX_MODEL_PATH: '' }),
          makeProfile(fixture),
        ),
    ).toThrow(/ONNX_MODEL_PATH/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture, {
            ONNX_MODEL_PATH: `${fixture.dir}/missing.onnx`,
          }),
          makeProfile(fixture),
        ),
    ).toThrow(/không tìm thấy model/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture, {
            ONNX_LABELS_PATH: `${fixture.dir}/missing.json`,
          }),
          makeProfile(fixture),
        ),
    ).toThrow(/không tìm thấy labels/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture, { ONNX_LABELS_PATH: fixture.modelPath }),
          makeProfile(fixture),
        ),
    ).toThrow(/không đọc được labels|không hợp lệ/);

    const badLabels = trackFixture(
      createOnnxFixture({
        scores: [0.9, 0.05, 0.03, 0.02],
        labels: [{ profileId: '' }, ...labels.slice(1)],
        inputSize: 32,
      }),
    );
    expect(
      () =>
        new OnnxVisionProvider(makeConfig(badLabels), makeProfile(badLabels)),
    ).toThrow(/Labels ONNX/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture),
          makeProfile(fixture, { modelChecksumSha256: undefined }),
        ),
    ).toThrow(/modelChecksumSha256/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture),
          makeProfile(fixture, { modelChecksumSha256: '0'.repeat(64) }),
        ),
    ).toThrow(/checksum model không khớp/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture),
          makeProfile(fixture, { modelChecksumSha256: 'abc' }),
        ),
    ).toThrow(/modelChecksumSha256/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture),
          makeProfile(fixture, {
            preprocessVersion:
              'onnx-vision.v2' as unknown as ProviderProfile['preprocessVersion'],
          }),
        ),
    ).toThrow(/preprocessVersion không hỗ trợ/);

    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(fixture),
          makeProfile(fixture, {
            outputType: 'sigmoid' as unknown as ProviderProfile['outputType'],
          }),
        ),
    ).toThrow(/outputType không hỗ trợ/);
  });

  it('rejects labels.json with one class or duplicate profileId fail-fast with a real ONNX fixture', () => {
    const singleClass = trackFixture(
      createOnnxFixture({
        scores: [0.1],
        labels: [{ profileId: 'profile-1' }],
        inputSize: 32,
      }),
    );
    expect(
      () =>
        new OnnxVisionProvider(
          makeConfig(singleClass),
          makeProfile(singleClass),
        ),
    ).toThrow(/ít nhất 2 lớp/);

    const duplicate = trackFixture(
      createOnnxFixture({
        scores: [0.8, 0.7],
        labels: [{ profileId: 'profile-1' }, { profileId: 'profile-1' }],
        inputSize: 32,
      }),
    );
    expect(
      () =>
        new OnnxVisionProvider(makeConfig(duplicate), makeProfile(duplicate)),
    ).toThrow(/profileId bị trùng/);
  });

  it('fails fast when the model file cannot be loaded or mismatches inputSize/labels/output shape', async () => {
    const corrupt = trackFixture(
      createOnnxFixture({
        scores: [0.9, 0.05, 0.03, 0.02],
        labels,
        inputSize: 32,
      }),
    );
    const corruptModel = 'not-a-valid-onnx-model';
    writeFileSync(corrupt.modelPath, corruptModel);
    const corruptChecksum = createHash('sha256')
      .update(corruptModel)
      .digest('hex');
    const corruptProvider = new OnnxVisionProvider(
      makeConfig(corrupt),
      makeProfile(corrupt, { modelChecksumSha256: corruptChecksum }),
    );
    providers.push(corruptProvider);
    await expect(corruptProvider.whenReady()).rejects.toMatchObject({
      code: 'AI_PROVIDER_UNAVAILABLE',
    });

    const wrongInput = trackFixture(
      createOnnxFixture({
        scores: [0.9, 0.05, 0.03, 0.02],
        labels,
        inputSize: 16,
      }),
    );
    const wrongInputProvider = new OnnxVisionProvider(
      makeConfig(wrongInput),
      makeProfile(wrongInput, { inputSize: 32 }),
    );
    providers.push(wrongInputProvider);
    await expect(wrongInputProvider.whenReady()).rejects.toThrow(/32x32/);

    const wrongLabels = trackFixture(
      createOnnxFixture({
        scores: [0.6, 0.4],
        labels,
        inputSize: 32,
      }),
    );
    const wrongLabelProvider = new OnnxVisionProvider(
      makeConfig(wrongLabels),
      makeProfile(wrongLabels),
    );
    providers.push(wrongLabelProvider);
    await expect(wrongLabelProvider.whenReady()).rejects.toThrow(
      /labels\.json có 4 lớp/,
    );

    const dynamicRuntime: OnnxInferenceRuntime = {
      whenReady: vi.fn().mockResolvedValue({
        inputName: 'input',
        outputName: 'probs',
        inputDims: [1, 3, 32, 32],
        outputDims: [1, 'classes'],
      }),
      run: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
    };
    const { provider: dynamicProvider } = makeProvider(
      [0.9, 0.05, 0.03, 0.02],
      { runtime: dynamicRuntime },
    );
    await expect(dynamicProvider.whenReady()).rejects.toThrow(
      /output classes tĩnh/,
    );
    expect(dynamicRuntime.run).not.toHaveBeenCalled();
  });

  it('returns needsRetake when there are no images or no approved catalog', async () => {
    const { provider } = makeProvider([0.9, 0.05, 0.03, 0.02]);

    const emptyImages = await provider.analyze(visionInput([]));
    expect(emptyImages).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'NO_IMAGES',
      candidates: [],
    });

    const emptyCatalog = await provider.analyze(
      visionInput(
        [{ mediaId: 'media-1', mime: 'image/png', data: pngImage }],
        [],
      ),
    );
    expect(emptyCatalog).toMatchObject({
      providerAvailable: true,
      needsRetake: true,
      retakeReason: 'NO_APPROVED_CATALOG',
      candidates: [],
    });
  });

  it('never emits advice/dosage fields in candidates', async () => {
    const { provider } = makeProvider([0.9, 0.05, 0.03, 0.02]);
    const result: VisionAnalysisResult = await provider.analyze(
      visionInput([{ mediaId: 'media-1', mime: 'image/png', data: pngImage }]),
    );
    expect(Object.keys(result.candidates[0] ?? {}).sort()).toEqual([
      'confidence',
      'label',
      'observedSymptoms',
      'profileId',
    ]);
  });
});
