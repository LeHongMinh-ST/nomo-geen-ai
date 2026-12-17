import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { ReferenceEntry, ReferenceKind } from '@prisma/client';
import { normalizeText } from '../../../shared/utils/text.util.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';

export interface SpeciesCandidate {
  speciesId: string;
  name: string;
  isGeneric: boolean;
  matchedAlias: string;
}

export interface LocationCoordinates {
  lat: number;
  lon: number;
}

interface ReferenceSeed {
  kind: ReferenceKind;
  code: string;
  name: string;
  parentCode?: string;
  aliases?: string[];
  isGeneric?: boolean;
  metadata?: Record<string, unknown>;
}

const DEFAULT_CATALOG: ReferenceSeed[] = [
  {
    kind: 'SPECIES',
    code: 'CROP_CABBAGE_SWEET',
    name: 'Cải ngọt',
    aliases: ['cải ngọt', 'cải xanh', 'cải thìa', 'cải bẹ xanh'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_TOMATO',
    name: 'Cà chua',
    aliases: ['cà chua', 'cà chua bi'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_WATER_SPINACH',
    name: 'Rau muống',
    aliases: ['rau muống', 'rau muống nước'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_CUCUMBER',
    name: 'Dưa leo',
    aliases: ['dưa leo', 'dưa chuột'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_CHILI',
    name: 'Ớt',
    aliases: ['ớt', 'ớt cay'],
  },
  {
    kind: 'SPECIES',
    code: 'CROP_GENERIC_LEAFY',
    name: 'Rau cải',
    aliases: ['rau cải', 'rau xanh'],
    isGeneric: true,
  },
  {
    kind: 'PROVINCE',
    code: '01',
    name: 'Hà Nội',
    metadata: { lat: 21.0278, lon: 105.8342 },
  },
  {
    kind: 'COMMUNE',
    code: '00001',
    name: 'Phúc Xá',
    parentCode: '01',
    metadata: { lat: 21.046, lon: 105.844 },
  },
  {
    kind: 'PROVINCE',
    code: '79',
    name: 'Hồ Chí Minh',
    metadata: { lat: 10.8231, lon: 106.6297 },
  },
  {
    kind: 'COMMUNE',
    code: '26734',
    name: 'Bến Thành',
    parentCode: '79',
    metadata: { lat: 10.7725, lon: 106.698 },
  },
  {
    kind: 'PROVINCE',
    code: '48',
    name: 'Đà Nẵng',
    metadata: { lat: 16.0544, lon: 108.2022 },
  },
  {
    kind: 'COMMUNE',
    code: '20194',
    name: 'Hải Châu',
    parentCode: '48',
    metadata: { lat: 16.047, lon: 108.219 },
  },
  {
    kind: 'PROVINCE',
    code: '92',
    name: 'Cần Thơ',
    metadata: { lat: 10.0452, lon: 105.7469 },
  },
  {
    kind: 'COMMUNE',
    code: '31168',
    name: 'Ninh Kiều',
    parentCode: '92',
    metadata: { lat: 10.033, lon: 105.788 },
  },
];

@Injectable()
export class ReferenceCatalogService implements OnModuleInit {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureDefaultCatalog();
  }

  async ensureDefaultCatalog(): Promise<void> {
    if ((await this.repo.countReferenceEntries()) > 0) return;
    for (const entry of DEFAULT_CATALOG) {
      await this.repo.upsertReferenceEntry({
        kind: entry.kind,
        code: entry.code,
        name: entry.name,
        normalizedName: normalizeText(entry.name),
        parentCode: entry.parentCode ?? null,
        aliases: entry.aliases ?? [],
        isGeneric: entry.isGeneric ?? false,
        metadata: entry.metadata,
      });
    }
  }

  async list(kind?: ReferenceKind) {
    return this.repo.listReferenceEntries(kind, true);
  }

  upsertReference(input: {
    kind: ReferenceKind;
    code?: string;
    name: string;
    parentCode?: string;
    aliases?: string[];
    isGeneric?: boolean;
    metadata?: Record<string, unknown>;
  }): Promise<ReferenceEntry> {
    return this.repo.upsertReferenceEntry({
      kind: input.kind,
      code: input.code ?? null,
      name: input.name.trim(),
      normalizedName: normalizeText(input.name),
      parentCode: input.parentCode ?? null,
      aliases: input.aliases ?? [],
      isGeneric: input.isGeneric ?? false,
      metadata: input.metadata,
    });
  }

  /** Match species names/aliases inside free text; longest match wins. */
  async resolveSpeciesText(text: string): Promise<SpeciesCandidate[]> {
    const entries = await this.repo.listReferenceEntries('SPECIES', true);
    const normalizedText = ` ${normalizeText(text)} `;
    const matches: Array<{
      entry: ReferenceEntry;
      alias: string;
      length: number;
    }> = [];

    for (const entry of entries) {
      for (const alias of [entry.name, ...aliasesOf(entry)]) {
        const normalizedAlias = normalizeText(alias);
        if (normalizedAlias.length < 3) continue;
        if (
          normalizedText.includes(` ${normalizedAlias} `) ||
          normalizedText.includes(` ${normalizedAlias}`) ||
          normalizedText.includes(`${normalizedAlias} `)
        ) {
          matches.push({ entry, alias, length: normalizedAlias.length });
        }
      }
    }
    if (matches.length === 0) return [];
    const longest = Math.max(...matches.map((match) => match.length));
    const selected = new Map<string, SpeciesCandidate>();
    for (const match of matches) {
      if (match.length !== longest) continue;
      const id = match.entry.code ?? match.entry.id;
      if (!selected.has(id)) {
        selected.set(id, {
          speciesId: id,
          name: match.entry.name,
          isGeneric: match.entry.isGeneric,
          matchedAlias: match.alias,
        });
      }
    }
    return [...selected.values()];
  }

  async resolveAlias(query: string): Promise<ReferenceEntry[]> {
    const entries = await this.repo.listReferenceEntries(undefined, true);
    const normalized = normalizeText(query);
    return entries.filter((entry) => {
      if (normalizeText(entry.name) === normalized) return true;
      if (
        entry.code &&
        entry.code.toLowerCase() === query.trim().toLowerCase()
      ) {
        return true;
      }
      return aliasesOf(entry).some(
        (alias) => normalizeText(alias) === normalized,
      );
    });
  }

  async listSpecies(isGeneric = false): Promise<SpeciesCandidate[]> {
    const entries = await this.repo.listReferenceEntries('SPECIES', true);
    return entries
      .filter((entry) => entry.isGeneric === isGeneric)
      .map((entry) => ({
        speciesId: entry.code ?? entry.id,
        name: entry.name,
        isGeneric: entry.isGeneric,
        matchedAlias: entry.name,
      }));
  }

  async getLocationCoordinates(
    provinceCode: string,
    communeCode: string,
  ): Promise<LocationCoordinates | null> {
    const entries = await this.repo.listReferenceEntries(undefined, true);
    const normalizedProvince = provinceCode.trim().toUpperCase();
    const normalizedCommune = communeCode.trim().toUpperCase();
    const commune = entries.find(
      (entry) =>
        entry.kind === 'COMMUNE' &&
        entry.code?.toUpperCase() === normalizedCommune &&
        entry.parentCode?.toUpperCase() === normalizedProvince,
    );
    const coordinates = coordinatesOf(commune);
    if (coordinates) return coordinates;
    const province = entries.find(
      (entry) =>
        entry.kind === 'PROVINCE' &&
        entry.code?.toUpperCase() === normalizedProvince,
    );
    return coordinatesOf(province);
  }
}

function aliasesOf(entry: ReferenceEntry): string[] {
  if (!Array.isArray(entry.aliases)) return [];
  return entry.aliases.filter(
    (alias): alias is string => typeof alias === 'string',
  );
}

function coordinatesOf(
  entry: ReferenceEntry | undefined,
): LocationCoordinates | null {
  if (!entry?.metadata || typeof entry.metadata !== 'object') return null;
  if (Array.isArray(entry.metadata)) return null;
  if (!('lat' in entry.metadata) || !('lon' in entry.metadata)) return null;
  const lat = entry.metadata.lat;
  const lon = entry.metadata.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;
  return { lat, lon };
}
