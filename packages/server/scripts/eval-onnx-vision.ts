import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  loadVisionEvalCatalog,
  parseVisionEvalManifest,
  runVisionEval,
  type VisionEvalRecord,
} from '../src/eval/vision/vision-eval.js';
import { loadProjectEnv } from './load-env.js';

loadProjectEnv();

const rawArgs = process.argv.slice(2);
const { values } = parseArgs({
  args: rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs,
  options: {
    manifest: { type: 'string' },
    split: { type: 'string' },
    'image-root': { type: 'string' },
    model: { type: 'string' },
    labels: { type: 'string' },
    catalog: { type: 'string' },
    checksum: { type: 'string' },
    'model-version': { type: 'string', default: 'onnx-vision' },
    'output-type': { type: 'string', default: 'probabilities' },
    'input-size': { type: 'string', default: '224' },
    high: { type: 'string', default: '0.75' },
    medium: { type: 'string', default: '0.45' },
    output: { type: 'string' },
  },
});

const manifestPath = resolve(
  values.manifest ??
    process.env.VISION_EVAL_MANIFEST ??
    'prisma/seed-data/north-vietnam/vision/pilot-manifest.jsonl',
);
const imageRoot = resolve(
  values['image-root'] ??
    process.env.VISION_EVAL_IMAGE_ROOT ??
    dirname(manifestPath),
);
const modelPath = resolve(
  values.model ??
    process.env.ONNX_MODEL_PATH ??
    '/models/onnx-vision/model.onnx',
);
const labelsPath = resolve(
  values.labels ??
    process.env.ONNX_LABELS_PATH ??
    '/models/onnx-vision/labels.json',
);
const catalogPath = resolve(
  values.catalog ??
    process.env.VISION_EVAL_CATALOG ??
    resolve(dirname(modelPath), 'catalog.json'),
);
if (!existsSync(manifestPath))
  throw new Error(`Không tìm thấy manifest: ${manifestPath}`);
if (!existsSync(modelPath))
  throw new Error(`Không tìm thấy model: ${modelPath}`);
if (!existsSync(labelsPath))
  throw new Error(`Không tìm thấy labels: ${labelsPath}`);
if (!existsSync(catalogPath))
  throw new Error(`Không tìm thấy catalog: ${catalogPath}`);

const checksum =
  values.checksum ??
  process.env.ONNX_MODEL_CHECKSUM_SHA256 ??
  createHash('sha256').update(readFileSync(modelPath)).digest('hex');
let catalog = loadVisionEvalCatalog(readFileSync(catalogPath, 'utf8'));
if (catalog.length === 0) {
  const records = parseVisionEvalManifest(readFileSync(manifestPath, 'utf8'));
  catalog = deriveCatalog(records);
}
const high = Number(values.high);
const medium = Number(values.medium);
if (!Number.isFinite(high) || !Number.isFinite(medium) || medium >= high) {
  throw new Error(
    'Ngưỡng confidence không hợp lệ (cần 0 < medium < high <= 1).',
  );
}
const report = await runVisionEval({
  manifestPath,
  imageRoot,
  modelPath,
  labelsPath,
  modelChecksumSha256: checksum,
  modelVersion: values['model-version'] ?? 'onnx-vision',
  catalog,
  ...(values.split
    ? {
        splits: values.split
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      }
    : {}),
  outputType: values['output-type'] === 'logits' ? 'logits' : 'probabilities',
  inputSize: Number(values['input-size']),
  thresholds: { high, medium },
});
if (values.output) {
  writeFileSync(resolve(values.output), JSON.stringify(report, null, 2));
}
const summary = {
  dataset: report.dataset,
  model: report.model,
  metrics: report.metrics,
};
console.log(JSON.stringify(summary, null, 2));
if (report.metrics.errors > 0) process.exitCode = 1;

function deriveCatalog(records: VisionEvalRecord[]) {
  const seen = new Map<string, string>();
  for (const record of records) {
    if (record.expectedProfileId && !seen.has(record.expectedProfileId)) {
      seen.set(
        record.expectedProfileId,
        record.expectedLabel ?? record.expectedProfileId,
      );
    }
  }
  return [...seen.entries()].map(([profileId, label]) => ({
    profileId,
    label,
  }));
}
