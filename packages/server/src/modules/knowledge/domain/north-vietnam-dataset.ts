import { createHash } from 'node:crypto';
import { z } from 'zod';

export const NORTH_VIETNAM_DATASET_VERSION = 1;

const domainSchema = z.enum(['CROP', 'LIVESTOCK', 'AQUA']);
const levelSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
const ipmKindSchema = z.enum(['CULTURAL', 'MANUAL', 'BIOLOGICAL', 'CHEMICAL']);

export const northVietnamSourceSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(300),
  publisher: z.string().trim().min(1).max(200),
  url: z.string().url().optional(),
  accessedAt: z.string().date().optional(),
  kind: z.string().trim().min(1).max(60).optional(),
});

export const northVietnamSpeciesSchema = z.object({
  code: z.string().trim().min(3).max(80),
  domain: domainSchema,
  name: z.string().trim().min(1).max(200),
  scientificName: z.string().trim().min(1).max(240),
  aliases: z.array(z.string().trim().min(1).max(200)).min(1),
  role: z.string().trim().min(1).max(300),
  sourceIds: z.array(z.string().trim().min(1)).min(1),
});

export const northVietnamDiseaseSchema = z.object({
  externalId: z.string().trim().min(3).max(80),
  domain: domainSchema,
  speciesIds: z.array(z.string().trim().min(1)).min(1),
  commonName: z.string().trim().min(1).max(200),
  scientificName: z.string().trim().min(1).max(240).nullable(),
  aliases: z.array(z.string().trim().min(1).max(200)).min(1),
  symptomTags: z.array(z.string().trim().min(1).max(120)).min(3),
  distinguishingSigns: z.array(z.string().trim().min(1).max(500)).min(1),
  summary: z.string().trim().min(1).max(1000),
  severity: levelSchema,
  spreadRisk: levelSchema,
  ipmSteps: z
    .array(
      z.object({
        order: z.number().int().positive(),
        kind: ipmKindSchema,
        instruction: z.string().trim().min(1).max(500),
      }),
    )
    .min(2),
  sourceIds: z.array(z.string().trim().min(1)).min(1),
});

export type NorthVietnamDomain = z.infer<typeof domainSchema>;
export type NorthVietnamSource = z.infer<typeof northVietnamSourceSchema>;
export type NorthVietnamSpecies = z.infer<typeof northVietnamSpeciesSchema>;
export type NorthVietnamDisease = z.infer<typeof northVietnamDiseaseSchema>;

export interface NorthVietnamDataset {
  sources: NorthVietnamSource[];
  species: NorthVietnamSpecies[];
  diseases: NorthVietnamDisease[];
}

export interface NorthVietnamKnowledgeArtifact {
  externalId: string;
  knowledgeItemId: string;
  profileId: string;
  disease: NorthVietnamDisease;
  kind: 'PEST_DISEASE';
  title: string;
  summary: string;
  content: Array<{ type: 'heading' | 'paragraph'; text: string }>;
  scope: { speciesIds: string[] };
  sources: Array<{
    title: string;
    publisher?: string;
    url?: string;
    accessedAt?: string;
  }>;
  profile: {
    id: string;
    knowledgeItemId: string;
    knowledgeVersion: number;
    domain: NorthVietnamDomain;
    speciesIds: string[];
    commonName: string;
    scientificName: string | null;
    symptomTags: string[];
    severity: string;
    spreadRisk: string;
    ipmSteps: NorthVietnamDisease['ipmSteps'];
    sources: NorthVietnamKnowledgeArtifact['sources'];
    scope: { speciesIds: string[] };
  };
}

export interface NorthVietnamKnowledgeItemExport {
  externalId: string;
  kind: 'PEST_DISEASE';
  title: string;
  summary: string;
  content: Array<{ type: 'heading' | 'paragraph'; text: string }>;
  scope: { speciesIds: string[] };
  sources: NorthVietnamKnowledgeArtifact['sources'];
}

const domainPrefix: Record<NorthVietnamDomain, string> = {
  CROP: 'CROP_',
  LIVESTOCK: 'LIVESTOCK_',
  AQUA: 'AQUA_',
};

const ipmKindLabel: Record<
  NorthVietnamDisease['ipmSteps'][number]['kind'],
  string
> = {
  CULTURAL: 'Canh tác',
  MANUAL: 'Thủ công',
  BIOLOGICAL: 'Sinh học',
  CHEMICAL: 'Hóa học',
};

/** Deterministic UUID so re-running the seed stays idempotent. */
export function northVietnamUuid(seed: string): string {
  const bytes = createHash('sha1')
    .update(`nomogreen-north-vietnam:${seed}`)
    .digest();
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function validateNorthVietnamDataset(
  rawSources: unknown,
  rawSpecies: unknown,
  rawDiseases: unknown,
): { dataset: NorthVietnamDataset; errors: string[] } {
  const errors: string[] = [];
  const sourcesResult = z.array(northVietnamSourceSchema).safeParse(rawSources);
  const speciesResult = z
    .array(northVietnamSpeciesSchema)
    .safeParse(rawSpecies);
  const diseasesResult = z
    .array(northVietnamDiseaseSchema)
    .safeParse(rawDiseases);

  if (!sourcesResult.success) {
    errors.push(
      ...sourcesResult.error.issues.map(
        (issue) => `sources: ${issue.path.join('.')}: ${issue.message}`,
      ),
    );
  }
  if (!speciesResult.success) {
    errors.push(
      ...speciesResult.error.issues.map(
        (issue) => `species: ${issue.path.join('.')}: ${issue.message}`,
      ),
    );
  }
  if (!diseasesResult.success) {
    errors.push(
      ...diseasesResult.error.issues.map(
        (issue) => `diseases: ${issue.path.join('.')}: ${issue.message}`,
      ),
    );
  }
  if (
    !sourcesResult.success ||
    !speciesResult.success ||
    !diseasesResult.success
  ) {
    return {
      dataset: { sources: [], species: [], diseases: [] },
      errors,
    };
  }

  const sources = sourcesResult.data;
  const species = speciesResult.data;
  const diseases = diseasesResult.data;
  const sourceIds = new Set<string>();
  const speciesByCode = new Map<string, NorthVietnamSpecies>();
  const diseaseIds = new Set<string>();

  for (const source of sources) {
    if (sourceIds.has(source.id))
      errors.push(`sources: duplicate id ${source.id}`);
    sourceIds.add(source.id);
  }

  for (const item of species) {
    if (speciesByCode.has(item.code))
      errors.push(`species: duplicate code ${item.code}`);
    speciesByCode.set(item.code, item);
    if (!item.code.startsWith(domainPrefix[item.domain])) {
      errors.push(
        `species: ${item.code} must start with ${domainPrefix[item.domain]}`,
      );
    }
    for (const sourceId of item.sourceIds) {
      if (!sourceIds.has(sourceId))
        errors.push(
          `species: ${item.code} references unknown source ${sourceId}`,
        );
    }
  }

  const coveredSpecies = new Set<string>();
  for (const disease of diseases) {
    if (diseaseIds.has(disease.externalId)) {
      errors.push(`diseases: duplicate externalId ${disease.externalId}`);
    }
    diseaseIds.add(disease.externalId);
    for (const sourceId of disease.sourceIds) {
      if (!sourceIds.has(sourceId)) {
        errors.push(
          `diseases: ${disease.externalId} references unknown source ${sourceId}`,
        );
      }
    }
    for (const speciesId of disease.speciesIds) {
      const host = speciesByCode.get(speciesId);
      if (!host) {
        errors.push(
          `diseases: ${disease.externalId} references unknown species ${speciesId}`,
        );
        continue;
      }
      if (host.domain !== disease.domain) {
        errors.push(
          `diseases: ${disease.externalId} domain ${disease.domain} does not match host ${speciesId} domain ${host.domain}`,
        );
      }
      coveredSpecies.add(speciesId);
    }
    const orders = disease.ipmSteps.map((step) => step.order);
    if (new Set(orders).size !== orders.length) {
      errors.push(`diseases: ${disease.externalId} has duplicate IPM order`);
    }
  }

  for (const item of species) {
    if (!coveredSpecies.has(item.code)) {
      errors.push(
        `species: ${item.code} has no disease/pest profile in this dataset`,
      );
    }
  }

  return { dataset: { sources, species, diseases }, errors };
}

export function buildNorthVietnamArtifacts(
  dataset: NorthVietnamDataset,
): NorthVietnamKnowledgeArtifact[] {
  const speciesByCode = new Map(
    dataset.species.map((entry) => [entry.code, entry]),
  );
  const sourceById = new Map(dataset.sources.map((entry) => [entry.id, entry]));

  return dataset.diseases.map((disease) => {
    const hosts = disease.speciesIds
      .map((id) => speciesByCode.get(id)?.name ?? id)
      .join(', ');
    const sources = disease.sourceIds.map((id) => {
      const source = sourceById.get(id);
      if (!source)
        throw new Error(`Missing source ${id} for ${disease.externalId}`);
      return {
        title: source.title,
        publisher: source.publisher,
        ...(source.url ? { url: source.url } : {}),
        ...(source.accessedAt ? { accessedAt: source.accessedAt } : {}),
      };
    });
    const content: NorthVietnamKnowledgeArtifact['content'] = [
      { type: 'heading', text: 'Dấu hiệu nhận biết' },
      { type: 'paragraph', text: `Vật chủ: ${hosts}.` },
      {
        type: 'paragraph',
        text: `Dấu hiệu chính: ${disease.symptomTags.join(', ')}.`,
      },
      {
        type: 'paragraph',
        text: `Phân biệt: ${disease.distinguishingSigns.join(' ')}`,
      },
      ...(disease.aliases.length > 0
        ? [
            {
              type: 'paragraph' as const,
              text: `Tên gọi khác: ${disease.aliases.join(', ')}.`,
            },
          ]
        : []),
      { type: 'heading', text: 'Phòng và xử lý' },
      ...disease.ipmSteps.map((step) => ({
        type: 'paragraph' as const,
        text: `${ipmKindLabel[step.kind]}: ${step.instruction}`,
      })),
    ];
    const externalId = `north-vietnam:${disease.externalId}`;
    const knowledgeItemId = northVietnamUuid(`knowledge:${disease.externalId}`);
    const profileId = northVietnamUuid(`profile:${disease.externalId}`);
    const scope = { speciesIds: [...disease.speciesIds] };
    return {
      externalId,
      knowledgeItemId,
      profileId,
      disease,
      kind: 'PEST_DISEASE' as const,
      title: disease.commonName,
      summary: disease.summary,
      content,
      scope,
      sources,
      profile: {
        id: profileId,
        knowledgeItemId,
        knowledgeVersion: 1,
        domain: disease.domain,
        speciesIds: [...disease.speciesIds],
        commonName: disease.commonName,
        scientificName: disease.scientificName,
        symptomTags: [...disease.symptomTags],
        severity: disease.severity,
        spreadRisk: disease.spreadRisk,
        ipmSteps: disease.ipmSteps,
        sources,
        scope,
      },
    };
  });
}

export function toKnowledgeImportItems(
  artifacts: NorthVietnamKnowledgeArtifact[],
): NorthVietnamKnowledgeItemExport[] {
  return artifacts.map((artifact) => ({
    externalId: artifact.externalId,
    kind: artifact.kind,
    title: artifact.title,
    summary: artifact.summary,
    content: artifact.content,
    scope: artifact.scope,
    sources: artifact.sources,
  }));
}

export interface NorthVietnamDatasetBundle {
  dataset: NorthVietnamDataset;
  errors: string[];
  artifacts: NorthVietnamKnowledgeArtifact[];
  importItems: NorthVietnamKnowledgeItemExport[];
}

/** Validate raw Bắc Bộ data and build its deterministic artifacts/export rows. */
export function prepareNorthVietnamDataset(
  rawSources: unknown,
  rawSpecies: unknown,
  rawDiseases: unknown,
): NorthVietnamDatasetBundle {
  const result = validateNorthVietnamDataset(
    rawSources,
    rawSpecies,
    rawDiseases,
  );
  const artifacts =
    result.errors.length === 0
      ? buildNorthVietnamArtifacts(result.dataset)
      : [];
  return {
    ...result,
    artifacts,
    importItems: toKnowledgeImportItems(artifacts),
  };
}
