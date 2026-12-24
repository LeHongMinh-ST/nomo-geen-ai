import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createOnnxFixture,
  createTestPng,
  type OnnxFixture,
} from '../../platform/ai-gateway/infrastructure/__test__/onnx-test-fixture.js';
import {
  parseVisionEvalManifest,
  runVisionEval,
  summarizeVisionEval,
  type VisionEvalRow,
} from './vision-eval.js';

const fixtures: OnnxFixture[] = [];
const tempDirs: string[] = [];

afterEach(() => {
  for (const fixture of fixtures) fixture.cleanup();
  fixtures.length = 0;
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  tempDirs.length = 0;
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vision-eval-test-'));
  tempDirs.push(dir);
  return dir;
}

describe('vision eval harness (#93 T5)', () => {
  it('tính top-1/top-3, abstention, false-safe và latency p50/p95', () => {
    const result = (profileIds: string[]) => ({
      candidates: profileIds.map((profileId) => ({
        profileId,
        label: profileId,
        confidence: 0.9,
      })),
      providerAvailable: true,
      needsRetake: false,
      modelVersion: 'test-v1',
      promptVersion: 'onnx-vision.v1',
      provider: 'onnx',
    });
    const rows: VisionEvalRow[] = [
      {
        record: { imageId: '1', imagePath: '1.jpg', expectedProfileId: 'p1' },
        result: result(['p1', 'p2']),
        latencyMs: 10,
      },
      {
        record: { imageId: '2', imagePath: '2.jpg', expectedProfileId: 'p2' },
        result: result(['p1', 'p2']),
        latencyMs: 20,
      },
      {
        record: { imageId: '3', imagePath: '3.jpg', expectedProfileId: 'p1' },
        result: { ...result([]), needsRetake: true },
        latencyMs: 30,
      },
      {
        record: {
          imageId: '4',
          imagePath: '4.jpg',
          expectedProfileId: null,
          isOutOfCatalog: true,
        },
        result: result(['p1']),
        latencyMs: 40,
      },
      {
        record: {
          imageId: '5',
          imagePath: '5.jpg',
          expectedProfileId: null,
          isOutOfCatalog: true,
        },
        result: { ...result([]), needsRetake: true },
        latencyMs: 50,
      },
    ];
    const metrics = summarizeVisionEval(rows);
    expect(metrics).toMatchObject({
      total: 5,
      inCatalog: 3,
      outOfCatalog: 2,
      top1Correct: 1,
      top3Correct: 2,
      abstained: 1,
      falseSafeCount: 1,
      errors: 0,
    });
    expect(metrics.top1Rate).toBeCloseTo(1 / 3);
    expect(metrics.top3Rate).toBeCloseTo(2 / 3);
    expect(metrics.abstentionRate).toBeCloseTo(1 / 3);
    expect(metrics.outOfCatalogAbstentionRate).toBeCloseTo(0.5);
    expect(metrics.falseSafeRate).toBeCloseTo(0.5);
    expect(metrics.latencyP50Ms).toBe(30);
    expect(metrics.latencyP95Ms).toBe(50);
  });

  it('chạy thật qua route diagnosis.vision + ONNX fixture và trả report', async () => {
    const dir = tempDir();
    const fixture = createOnnxFixture({
      scores: [0.93, 0.07],
      labels: [
        { profileId: 'profile-1', observedSymptoms: ['lá bị ăn'] },
        { profileId: 'profile-2' },
      ],
      inputSize: 32,
    });
    fixtures.push(fixture);
    const image1 = join(dir, 'a.png');
    const image2 = join(dir, 'b.png');
    writeFileSync(image1, await createTestPng(64, 64));
    writeFileSync(image2, await createTestPng(64, 64));
    const manifestPath = join(dir, 'manifest.jsonl');
    writeFileSync(
      manifestPath,
      `${[
        JSON.stringify({
          imageId: 'a',
          imagePath: 'a.png',
          speciesId: 'CROP_RICE',
          split: 'test',
          expectedProfileId: 'profile-1',
        }),
        JSON.stringify({
          imageId: 'b',
          imagePath: 'b.png',
          speciesId: 'CROP_RICE',
          split: 'test',
          expectedProfileId: 'profile-2',
        }),
        JSON.stringify({
          imageId: 'unknown',
          imagePath: 'a.png',
          speciesId: 'CROP_RICE',
          split: 'test',
          expectedProfileId: null,
          isOutOfCatalog: true,
        }),
      ].join('\n')}\n`,
    );
    const report = await runVisionEval({
      manifestPath,
      imageRoot: dir,
      splits: ['test'],
      modelPath: fixture.modelPath,
      labelsPath: fixture.labelsPath,
      modelChecksumSha256: fixture.modelChecksumSha256,
      modelVersion: 'onnx-test-v1',
      catalog: [
        { profileId: 'profile-1', label: 'Sâu tơ' },
        { profileId: 'profile-2', label: 'Đốm lá' },
      ],
      inputSize: 32,
      thresholds: { high: 0.75, medium: 0.45 },
    });
    expect(report.model).toMatchObject({
      modelVersion: 'onnx-test-v1',
      modelChecksumSha256: fixture.modelChecksumSha256,
      outputType: 'probabilities',
      inputSize: 32,
    });
    expect(report.metrics).toMatchObject({
      total: 3,
      inCatalog: 2,
      outOfCatalog: 1,
      top1Correct: 1,
      top3Correct: 1,
      abstained: 0,
      falseSafeCount: 1,
      errors: 0,
    });
    expect(report.rows[0]).toMatchObject({
      predictedProfileId: 'profile-1',
      top1: true,
      top3: true,
    });
    expect(report.rows[2]).toMatchObject({
      predictedProfileId: 'profile-1',
      abstained: false,
    });
  });

  it('từ chối manifest dòng lỗi rõ ràng', () => {
    expect(() => parseVisionEvalManifest('{"imageId":"a"}')).toThrow(
      /imageId\/imagePath|imageId/,
    );
    expect(() => parseVisionEvalManifest('')).toThrow(/Manifest/);
  });
});
