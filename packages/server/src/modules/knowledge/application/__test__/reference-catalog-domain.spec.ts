import { describe, expect, it } from 'vitest';
import { normalizeText } from '../../../../shared/text/text.util.js';
import type { KnowledgeRepository } from '../../domain/knowledge.repository.js';
import { SPECIES_SEED } from '../../domain/species-catalog.js';
import { ReferenceCatalogService } from '../reference-catalog.service.js';

function makeCatalog(): ReferenceCatalogService {
  const entries = SPECIES_SEED.map((entry) => ({
    id: entry.code,
    kind: 'SPECIES' as const,
    code: entry.code,
    name: entry.name,
    normalizedName: normalizeText(entry.name),
    parentCode: null,
    aliases: entry.aliases,
    isGeneric: entry.isGeneric ?? false,
    metadata: { domain: entry.domain },
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
  const repo = {
    listReferenceEntries: async (kind?: string) =>
      kind && kind !== 'SPECIES' ? [] : entries,
  } as unknown as KnowledgeRepository;
  return new ReferenceCatalogService(repo);
}

describe('ReferenceCatalogService domain species', () => {
  it('returns species seed for all three domains with domain metadata', async () => {
    const catalog = makeCatalog();
    const crop = await catalog.listSpecies(false, 'CROP');
    const livestock = await catalog.listSpecies(false, 'LIVESTOCK');
    const aqua = await catalog.listSpecies(false, 'AQUA');

    expect(crop.map((item) => item.speciesId)).toContain('CROP_CABBAGE_SWEET');
    expect(livestock.map((item) => item.speciesId).sort()).toEqual([
      'LIVESTOCK_CATTLE',
      'LIVESTOCK_CHICKEN',
      'LIVESTOCK_DUCK',
      'LIVESTOCK_PIG',
    ]);
    expect(aqua.map((item) => item.speciesId).sort()).toEqual([
      'AQUA_CARP',
      'AQUA_SHRIMP',
      'AQUA_TILAPIA',
    ]);
    expect(livestock.every((item) => item.domain === 'LIVESTOCK')).toBe(true);
    expect(aqua.every((item) => item.domain === 'AQUA')).toBe(true);
    expect(crop.every((item) => item.domain === 'CROP')).toBe(true);
  });

  it('filters generic species by domain and preserves domain while resolving text', async () => {
    const catalog = makeCatalog();
    const genericCrop = await catalog.listSpecies(true, 'CROP');
    expect(genericCrop.map((item) => item.speciesId)).toEqual([
      'CROP_GENERIC_LEAFY',
    ]);
    expect(await catalog.listSpecies(true, 'LIVESTOCK')).toEqual([]);

    const chicken = await catalog.resolveSpeciesText(
      'Nuôi 12 con gà trong chuồng',
    );
    expect(chicken).toEqual([
      expect.objectContaining({
        speciesId: 'LIVESTOCK_CHICKEN',
        domain: 'LIVESTOCK',
      }),
    ]);
    const shrimp = await catalog.resolveSpeciesText('Nuôi tôm sú trong ao');
    expect(shrimp).toEqual([
      expect.objectContaining({
        speciesId: 'AQUA_SHRIMP',
        domain: 'AQUA',
      }),
    ]);
  });
});
