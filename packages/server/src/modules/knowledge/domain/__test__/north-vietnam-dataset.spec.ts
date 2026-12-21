import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildNorthVietnamArtifacts,
  northVietnamUuid,
  toKnowledgeImportItems,
  validateNorthVietnamDataset,
} from '../north-vietnam-dataset.js';

const dataUrl = (name: string) =>
  new URL(
    `../../../../../prisma/seed-data/north-vietnam/${name}`,
    import.meta.url,
  );

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(dataUrl(name), 'utf8')) as T;
}

function loadRaw() {
  return {
    sources: readJson<unknown[]>('sources.json'),
    species: readJson<{ species: unknown[] }>('species.json').species,
    diseases: [
      ...readJson<{ profiles: unknown[] }>('crop-diseases.json').profiles,
      ...readJson<{ profiles: unknown[] }>('livestock-diseases.json').profiles,
      ...readJson<{ profiles: unknown[] }>('aqua-diseases.json').profiles,
    ],
  };
}

describe('north Vietnam dataset', () => {
  it('validates counts, domains, references and full species coverage', () => {
    const raw = loadRaw();
    const { dataset, errors } = validateNorthVietnamDataset(
      raw.sources,
      raw.species,
      raw.diseases,
    );

    expect(errors).toEqual([]);
    const countByDomain = (items: Array<{ domain: string }>) =>
      items.reduce<Record<string, number>>((counts, item) => {
        counts[item.domain] = (counts[item.domain] ?? 0) + 1;
        return counts;
      }, {});

    expect(countByDomain(dataset.species)).toEqual({
      CROP: 27,
      LIVESTOCK: 25,
      AQUA: 25,
    });
    expect(countByDomain(dataset.diseases)).toEqual({
      CROP: 25,
      LIVESTOCK: 25,
      AQUA: 25,
    });
    expect(dataset.sources).toHaveLength(12);
  });

  it('builds one approved knowledge artifact per disease with deterministic ids', () => {
    const raw = loadRaw();
    const { dataset } = validateNorthVietnamDataset(
      raw.sources,
      raw.species,
      raw.diseases,
    );
    const artifacts = buildNorthVietnamArtifacts(dataset);

    expect(artifacts).toHaveLength(75);
    expect(new Set(artifacts.map((item) => item.externalId)).size).toBe(75);
    expect(new Set(artifacts.map((item) => item.knowledgeItemId)).size).toBe(
      75,
    );
    expect(new Set(artifacts.map((item) => item.profileId)).size).toBe(75);
    for (const artifact of artifacts) {
      expect(artifact.externalId.startsWith('north-vietnam:')).toBe(true);
      expect(artifact.content.length).toBeGreaterThanOrEqual(6);
      expect(artifact.sources.length).toBeGreaterThan(0);
      expect(artifact.profile.speciesIds.length).toBeGreaterThan(0);
    }
    expect(northVietnamUuid('knowledge:crop-rice-blast')).toBe(
      artifacts.find((item) => item.disease.externalId === 'crop-rice-blast')
        ?.knowledgeItemId,
    );
    expect(toKnowledgeImportItems(artifacts)).toHaveLength(75);
  });

  it('keeps golden queries and vision collection plan aligned with all profiles', () => {
    const raw = loadRaw();
    const { dataset } = validateNorthVietnamDataset(
      raw.sources,
      raw.species,
      raw.diseases,
    );
    const diseaseIds = new Set(dataset.diseases.map((item) => item.externalId));
    const golden = readFileSync(
      dataUrl('vector-db/golden-queries.jsonl'),
      'utf8',
    )
      .trim()
      .split('\n')
      .map(
        (line) =>
          JSON.parse(line) as { query: string; expectedExternalIds: string[] },
      );
    expect(golden).toHaveLength(21);
    for (const item of golden) {
      expect(item.query.length).toBeGreaterThan(10);
      for (const id of item.expectedExternalIds)
        expect(diseaseIds.has(id)).toBe(true);
    }

    const plan = readJson<{
      diseases: Array<{
        externalId: string;
        trainTarget: number;
        testTarget: number;
      }>;
    }>('vision/collection-plan.json');
    expect(plan.diseases).toHaveLength(dataset.diseases.length + 6);
    const planIds = new Set(plan.diseases.map((item) => item.externalId));
    for (const id of diseaseIds) expect(planIds.has(id)).toBe(true);
    expect(planIds.has('seed-anthracnose')).toBe(true);
    expect(planIds.has('seed-white-spot-shrimp')).toBe(true);
    expect(
      plan.diseases.every(
        (item) => item.trainTarget === 15 && item.testTarget === 5,
      ),
    ).toBe(true);
  });
});
