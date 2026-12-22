import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface CollectionPlanDisease {
  externalId: string;
  domain: string;
  commonName: string;
  trainTarget: number;
  validationTarget: number;
  testTarget: number;
  hardNegativeTarget: number;
}

interface CollectionPlan {
  targets: Record<string, number>;
  diseases: CollectionPlanDisease[];
}

interface ManifestRow {
  imageId?: unknown;
  imagePath?: unknown;
  diseaseExternalId?: unknown;
  speciesId?: unknown;
  domain?: unknown;
  view?: unknown;
  stage?: unknown;
  labelStatus?: unknown;
  split?: unknown;
  license?: unknown;
  consent?: unknown;
  sessionId?: unknown;
  expertId?: unknown;
  isOutOfCatalog?: unknown;
}

const DATA_DIR = resolve(
  process.cwd(),
  'prisma/seed-data/north-vietnam/vision',
);
const rawArgs = process.argv.slice(2);
const cliArgs = rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs;
const args = new Set(cliArgs);
function argValue(flag: string, fallback: string): string {
  const index = cliArgs.indexOf(flag);
  if (index >= 0 && cliArgs[index + 1]) return cliArgs[index + 1] ?? fallback;
  return fallback;
}
const planPath = resolve(
  argValue('--plan', resolve(DATA_DIR, 'collection-plan.json')),
);
const manifestPath = resolve(
  argValue('--manifest', resolve(DATA_DIR, 'manifest.jsonl')),
);
const allowReviewed = args.has('--allow-expert-reviewed');
const jsonOutput = args.has('--json');
const plan = JSON.parse(readFileSync(planPath, 'utf8')) as CollectionPlan;

const errors: string[] = [];
const rows: ManifestRow[] = [];
if (!existsSync(manifestPath)) {
  errors.push(`Thiếu manifest: ${manifestPath}`);
} else {
  const lines = readFileSync(manifestPath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const [index, line] of lines.entries()) {
    try {
      rows.push(JSON.parse(line) as ManifestRow);
    } catch {
      errors.push(`manifest.jsonl dòng ${index + 1}: JSON không hợp lệ`);
    }
  }
}

const requiredStrings = [
  'imageId',
  'imagePath',
  'diseaseExternalId',
  'speciesId',
  'domain',
  'view',
  'stage',
  'labelStatus',
  'split',
  'license',
  'consent',
  'sessionId',
] as const;
const validSplits: Record<string, true> = {
  train: true,
  validation: true,
  test: true,
};
const validLabelStatuses: Record<string, true> = {
  EXPERT_CONFIRMED: true,
  EXPERT_REVIEWED: true,
  UNLABELED: true,
  UNKNOWN: true,
};
const seenImageIds = new Set<string>();
const sessionSplits = new Map<string, Set<string>>();
const counts = new Map<
  string,
  { train: number; validation: number; test: number; hardNegative: number }
>();
for (const disease of plan.diseases) {
  counts.set(disease.externalId, {
    train: 0,
    validation: 0,
    test: 0,
    hardNegative: 0,
  });
}

for (const [index, row] of rows.entries()) {
  const where = `manifest.jsonl dòng ${index + 1}`;
  for (const field of requiredStrings) {
    if (typeof row[field] !== 'string' || !(row[field] as string).trim()) {
      errors.push(`${where}: thiếu ${field}`);
    }
  }
  if (typeof row.split === 'string' && validSplits[row.split] !== true) {
    errors.push(`${where}: split không hợp lệ`);
  }
  if (
    typeof row.labelStatus === 'string' &&
    validLabelStatuses[row.labelStatus] !== true
  ) {
    errors.push(`${where}: labelStatus không hợp lệ`);
  }
  if (typeof row.imageId === 'string') {
    if (seenImageIds.has(row.imageId)) errors.push(`${where}: trùng imageId`);
    seenImageIds.add(row.imageId);
  }
  if (typeof row.diseaseExternalId === 'string') {
    const bucket = counts.get(row.diseaseExternalId);
    if (!bucket) {
      errors.push(`${where}: diseaseExternalId không có trong collection-plan`);
    } else if (
      row.split === 'train' ||
      row.split === 'validation' ||
      row.split === 'test'
    ) {
      if (row.isOutOfCatalog === true) bucket.hardNegative += 1;
      else if (
        row.labelStatus === 'EXPERT_CONFIRMED' ||
        (allowReviewed && row.labelStatus === 'EXPERT_REVIEWED')
      )
        bucket[row.split] += 1;
    }
  }
  if (typeof row.sessionId === 'string' && typeof row.split === 'string') {
    const splits = sessionSplits.get(row.sessionId) ?? new Set<string>();
    splits.add(row.split);
    sessionSplits.set(row.sessionId, splits);
  }
}

for (const [sessionId, splits] of sessionSplits) {
  if (splits.size > 1) {
    errors.push(
      `sessionId ${sessionId} xuất hiện ở nhiều split: ${[...splits].join(', ')}`,
    );
  }
}

const missing = plan.diseases.flatMap((disease) => {
  const bucket = counts.get(disease.externalId);
  if (!bucket) return [];
  const gaps: string[] = [];
  if (bucket.train < disease.trainTarget) {
    gaps.push(`train thiếu ${disease.trainTarget - bucket.train}`);
  }
  if (bucket.validation < disease.validationTarget) {
    gaps.push(
      `validation thiếu ${disease.validationTarget - bucket.validation}`,
    );
  }
  if (bucket.test < disease.testTarget) {
    gaps.push(`test thiếu ${disease.testTarget - bucket.test}`);
  }
  if (bucket.hardNegative < disease.hardNegativeTarget) {
    gaps.push(
      `hardNegative thiếu ${disease.hardNegativeTarget - bucket.hardNegative}`,
    );
  }
  return gaps.length > 0
    ? [{ externalId: disease.externalId, commonName: disease.commonName, gaps }]
    : [];
});

const summary = {
  manifestExists: existsSync(manifestPath),
  totalRows: rows.length,
  profilesInPlan: plan.diseases.length,
  missingProfiles: missing.length,
  errorCount: errors.length,
  readyForTraining: errors.length === 0 && missing.length === 0,
  planPath,
  manifestPath,
  labelPolicy: allowReviewed
    ? 'EXPERT_CONFIRMED or EXPERT_REVIEWED (pilot)'
    : 'EXPERT_CONFIRMED',
  missingPreview: missing.slice(0, 10),
  errors: errors.slice(0, 20),
};

if (jsonOutput) console.log(JSON.stringify(summary, null, 2));
else {
  console.log(
    JSON.stringify(
      {
        ...summary,
        note: summary.readyForTraining
          ? 'Manifest đạt hạn mức; có thể chạy đánh giá/train theo quy trình.'
          : 'Chưa đủ ảnh có license + nhãn chuyên gia theo collection-plan; xem vision/README.md.',
      },
      null,
      2,
    ),
  );
}
if (!summary.readyForTraining) process.exitCode = 1;
