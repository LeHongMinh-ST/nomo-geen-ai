import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type {
  ProductionDomain,
  ReferenceEntry,
  ReferenceKind,
} from '@prisma/client';
import { normalizeText } from '../../../shared/text/text.util.js';
import {
  buildAdminUnitReferenceEntries,
  LEGACY_ADMIN_UNIT_CODES,
} from '../domain/admin-unit-catalog.js';
import {
  KNOWLEDGE_REPOSITORY,
  type KnowledgeRepository,
} from '../domain/knowledge.repository.js';
import { SPECIES_SEED } from '../domain/species-catalog.js';
import { analyzeSpeciesMentions } from '../domain/species-matcher.js';

export interface SpeciesCandidate {
  speciesId: string;
  name: string;
  isGeneric: boolean;
  matchedAlias: string;
  domain?: ProductionDomain;
  uncertain?: boolean;
}

export interface QuestionSpecies {
  /** Specific species clearly named in the question. */
  speciesIds: string[];
  /** Members of a generic name used in the question. */
  groupSpeciesIds: string[];
  /** Possible names typed without (or with other) diacritics. */
  uncertainSpeciesIds: string[];
  /** The question names a crop/animal that is not in the catalog. */
  unknownSpecies: boolean;
}

export interface LocationCoordinates {
  lat: number;
  lon: number;
}

export interface ResolvedLocation {
  provinceCode: string;
  communeCode: string;
  provinceName: string;
  communeName: string;
  label: string;
}

export interface LocationResolution {
  match: ResolvedLocation | null;
  candidates: ResolvedLocation[];
  ambiguous: boolean;
}

export interface ProvinceMention {
  provinceCode: string;
  provinceName: string;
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

const DEFAULT_CATALOG_CHUNK_SIZE = 100;

function defaultCatalog(): ReferenceSeed[] {
  return [
    ...SPECIES_SEED.map((entry) => ({
      kind: 'SPECIES' as const,
      code: entry.code,
      name: entry.name,
      aliases: entry.aliases,
      isGeneric: entry.isGeneric ?? false,
      metadata: { domain: entry.domain },
    })),
    ...buildAdminUnitReferenceEntries().entries,
  ];
}

@Injectable()
export class ReferenceCatalogService implements OnModuleInit {
  constructor(
    @Inject(KNOWLEDGE_REPOSITORY)
    private readonly repo: KnowledgeRepository,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureDefaultCatalog();
  }

  /**
   * Reconcile the default catalog by code. Existing demo/seed rows must not
   * stop a newer catalog from being installed on an older database.
   */
  async ensureDefaultCatalog(): Promise<void> {
    const entries = defaultCatalog();
    const existing = await this.repo.listReferenceEntries(undefined, false);
    const existingByCode = new Map(
      existing
        .filter((entry): entry is ReferenceEntry & { code: string } =>
          Boolean(entry.code),
        )
        .map((entry) => [entry.code.toUpperCase(), entry]),
    );
    const pending = entries.filter((entry) => {
      const current = existingByCode.get(entry.code.toUpperCase());
      if (!current) return true;
      return (
        current.kind !== entry.kind ||
        current.name !== entry.name ||
        current.normalizedName !== normalizeText(entry.name) ||
        (current.parentCode ?? null) !== (entry.parentCode ?? null) ||
        current.isGeneric !== (entry.isGeneric ?? false) ||
        current.status !== 'ACTIVE' ||
        JSON.stringify(current.aliases ?? []) !==
          JSON.stringify(entry.aliases ?? []) ||
        JSON.stringify(current.metadata ?? null) !==
          JSON.stringify(entry.metadata ?? null)
      );
    });
    for (
      let index = 0;
      index < pending.length;
      index += DEFAULT_CATALOG_CHUNK_SIZE
    ) {
      const chunk = pending.slice(index, index + DEFAULT_CATALOG_CHUNK_SIZE);
      await Promise.all(
        chunk.map((entry) =>
          this.repo.upsertReferenceEntry({
            kind: entry.kind,
            code: entry.code,
            name: entry.name,
            normalizedName: normalizeText(entry.name),
            parentCode: entry.parentCode ?? null,
            aliases: entry.aliases ?? [],
            isGeneric: entry.isGeneric ?? false,
            metadata: entry.metadata,
          }),
        ),
      );
    }
    const legacyCodes = LEGACY_ADMIN_UNIT_CODES.filter((code) =>
      existingByCode.has(code.toUpperCase()),
    );
    if (legacyCodes.length > 0) {
      await this.repo.deleteReferenceEntriesByCodes([...legacyCodes]);
    }
  }

  async list(kind?: ReferenceKind) {
    return this.repo.listReferenceEntries(kind, true);
  }

  async isLocationPairValid(
    provinceCode: string,
    communeCode: string,
  ): Promise<boolean> {
    const province = provinceCode.trim().toUpperCase();
    const commune = communeCode.trim().toUpperCase();
    if (!province || !commune) return false;
    const [provinces, communes] = await Promise.all([
      this.repo.listReferenceEntries('PROVINCE', true),
      this.repo.listReferenceEntries('COMMUNE', true),
    ]);
    return (
      provinces.some((entry) => entry.code?.toUpperCase() === province) &&
      communes.some(
        (entry) =>
          entry.code?.toUpperCase() === commune &&
          entry.parentCode?.toUpperCase() === province,
      )
    );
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

  /**
   * Species named in free text. More than one result means the text is
   * ambiguous; callers must not pick one on their own.
   */
  async resolveSpeciesText(text: string): Promise<SpeciesCandidate[]> {
    return analyzeSpeciesMentions(text, await this.speciesNames()).matches.map(
      ({ species, alias, uncertain }) => ({
        speciesId: species.id,
        name: species.name,
        isGeneric: species.isGeneric,
        matchedAlias: alias,
        ...(species.domain ? { domain: species.domain } : {}),
        ...(uncertain ? { uncertain } : {}),
      }),
    );
  }

  /**
   * Species scope of a knowledge question. A generic name ("rau cải") yields
   * its whole group for searching; it is never narrowed to one species here.
   */
  async resolveQuestionSpecies(text: string): Promise<QuestionSpecies> {
    const analysis = analyzeSpeciesMentions(text, await this.speciesNames());
    const { matches } = analysis;
    const idsOf = (uncertain: boolean) =>
      matches
        .filter(
          (match) => match.uncertain === uncertain && !match.species.isGeneric,
        )
        .map((match) => match.species.id);
    const specific = idsOf(false);
    const generic = matches.some((match) => match.species.isGeneric);
    const group =
      specific.length === 0 || generic
        ? analysis.group.map((species) => species.id)
        : [];
    return {
      speciesIds: specific,
      groupSpeciesIds: group.filter((id) => !specific.includes(id)),
      uncertainSpeciesIds: idsOf(true),
      unknownSpecies: analysis.unknownSpecies,
    };
  }

  private async speciesNames() {
    const entries = await this.repo.listReferenceEntries('SPECIES', true);
    return entries.map((entry) => ({
      id: entry.code ?? entry.id,
      name: entry.name,
      aliases: aliasesOf(entry),
      isGeneric: entry.isGeneric,
      ...speciesDomain(entry),
    }));
  }

  /**
   * Rank non-generic species by distinctive word overlap with a spoken/text
   * phrase. Used only to phrase a clarification question, never to auto-fill.
   */
  async suggestSpecies(text: string, limit = 3): Promise<SpeciesCandidate[]> {
    const entries = await this.repo.listReferenceEntries('SPECIES', true);
    const queryTokens = speciesTokens(text);
    if (queryTokens.length === 0) return [];
    const scored = entries
      .filter((entry) => !entry.isGeneric)
      .map((entry) => {
        const tokens = new Set(
          [entry.name, ...aliasesOf(entry)].flatMap((name) =>
            speciesTokens(name),
          ),
        );
        const score = queryTokens.reduce(
          (total, token) => total + (tokens.has(token) ? token.length : 0),
          0,
        );
        return { entry, score };
      })
      .filter((item) => item.score > 0)
      .sort(
        (left, right) =>
          right.score - left.score ||
          left.entry.name.localeCompare(right.entry.name),
      );
    return scored.slice(0, limit).map(({ entry }) => ({
      speciesId: entry.code ?? entry.id,
      name: entry.name,
      isGeneric: entry.isGeneric,
      matchedAlias: entry.name,
      ...speciesDomain(entry),
    }));
  }

  async resolveAlias(query: string): Promise<ReferenceEntry[]> {
    const entries = await this.repo.listReferenceEntries(undefined, true);
    const normalized = normalizeLocationName(query);
    return entries.filter((entry) => {
      if (normalizeLocationName(entry.name) === normalized) return true;
      if (
        entry.code &&
        entry.code.toLowerCase() === query.trim().toLowerCase()
      ) {
        return true;
      }
      return aliasesOf(entry).some(
        (alias) => normalizeLocationName(alias) === normalized,
      );
    });
  }

  async listSpecies(
    isGeneric = false,
    domain?: ProductionDomain,
  ): Promise<SpeciesCandidate[]> {
    const entries = await this.repo.listReferenceEntries('SPECIES', true);
    return entries
      .filter((entry) => entry.isGeneric === isGeneric)
      .filter((entry) => {
        if (!domain) return true;
        return speciesDomain(entry).domain === domain;
      })
      .map((entry) => ({
        speciesId: entry.code ?? entry.id,
        name: entry.name,
        isGeneric: entry.isGeneric,
        matchedAlias: entry.name,
        ...speciesDomain(entry),
      }));
  }

  /** Provinces explicitly named in free text (names, aliases or codes). */
  async resolveProvinceMentions(text: string): Promise<ProvinceMention[]> {
    const textTokens = locationTokens(text);
    if (textTokens.length === 0) return [];
    const provinces = await this.repo.listReferenceEntries('PROVINCE', true);
    const mentions = new Map<string, ProvinceMention>();
    for (const entry of provinces) {
      if (!entry.code) continue;
      if (entryLocationSpans(entry, textTokens).length === 0) continue;
      const provinceCode = entry.code.toUpperCase();
      if (!mentions.has(provinceCode)) {
        mentions.set(provinceCode, {
          provinceCode,
          provinceName: entry.name,
        });
      }
    }
    return [...mentions.values()];
  }

  /**
   * Resolve free Vietnamese text ("Ba Đình, Hà Nội", "phuong ba dinh ha noi")
   * to the current two-level province/ward catalog. Never guesses when the
   * text is ambiguous or unknown: callers ask the user instead.
   */
  async resolveLocationText(text: string): Promise<LocationResolution> {
    const textTokens = locationTokens(text);
    if (textTokens.length === 0) {
      return { match: null, candidates: [], ambiguous: false };
    }
    const entries = await this.repo.listReferenceEntries(undefined, true);
    const provinces = entries.filter((entry) => entry.kind === 'PROVINCE');
    const communes = entries.filter((entry) => entry.kind === 'COMMUNE');
    const matchedProvinces = provinces.filter(
      (entry) => entryLocationSpans(entry, textTokens).length > 0,
    );
    const provinceSpans = matchedProvinces.flatMap((entry) =>
      entryLocationSpans(entry, textTokens),
    );
    const provinceByCode = new Map(
      provinces
        .filter((entry): entry is ReferenceEntry & { code: string } =>
          Boolean(entry.code),
        )
        .map((entry) => [entry.code.toUpperCase(), entry]),
    );
    const toResolved = (commune: ReferenceEntry): ResolvedLocation | null => {
      if (!commune.code || !commune.parentCode) return null;
      const province = provinceByCode.get(commune.parentCode.toUpperCase());
      if (!province?.code) return null;
      return {
        provinceCode: province.code.toUpperCase(),
        communeCode: commune.code.toUpperCase(),
        provinceName: province.name,
        communeName: commune.name,
        label: `${commune.name}, ${province.name}`,
      };
    };
    const provinceCodes = new Set(
      matchedProvinces
        .map((entry) => entry.code?.toUpperCase())
        .filter((code): code is string => Boolean(code)),
    );
    const matchedCommunes = communes.filter((entry) => {
      if (
        provinceCodes.size > 0 &&
        !(entry.parentCode && provinceCodes.has(entry.parentCode.toUpperCase()))
      ) {
        return false;
      }
      // A ward whose name matches only inside a matched province name
      // ("Lào Cai" vs "Phường Lào Cai, Tỉnh Lào Cai") is not a ward mention.
      return entryLocationSpans(entry, textTokens).some(
        (span) =>
          !provinceSpans.some(
            (provinceSpan) =>
              span.start >= provinceSpan.start && span.end <= provinceSpan.end,
          ),
      );
    });
    const candidates = matchedCommunes
      .map(toResolved)
      .filter((item): item is ResolvedLocation => item !== null);
    const unique = new Map(
      candidates.map((item) => [
        `${item.provinceCode}:${item.communeCode}`,
        item,
      ]),
    );
    const list = [...unique.values()].slice(0, 4);
    if (list.length === 1) {
      return { match: list[0] ?? null, candidates: list, ambiguous: false };
    }
    return { match: null, candidates: list, ambiguous: list.length > 1 };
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

function normalizeLocationName(value: string): string {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function locationTokens(value: string): string[] {
  const normalized = value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return normalized ? normalized.split(' ') : [];
}

/**
 * Accent-insensitive matching would otherwise match different Vietnamese
 * diacritics ("gia đình" vs "Gia Định"). If a spoken token has diacritics it
 * must match the catalog token exactly; unaccented input still matches folded.
 */
function locationTokenMatches(textToken: string, nameToken: string): boolean {
  const foldedText = normalizeText(textToken);
  if (foldedText !== normalizeText(nameToken)) return false;
  if (foldedText !== textToken) return textToken === nameToken;
  return true;
}

interface TokenSpan {
  start: number;
  end: number;
}

function locationPhraseSpans(
  textTokens: string[],
  phrase: string,
): TokenSpan[] {
  const nameTokens = locationTokens(phrase);
  if (nameTokens.length === 0 || normalizeText(phrase).length < 2) return [];
  const spans: TokenSpan[] = [];
  for (
    let index = 0;
    index <= textTokens.length - nameTokens.length;
    index += 1
  ) {
    if (
      nameTokens.every((nameToken, offset) =>
        locationTokenMatches(textTokens[index + offset] ?? '', nameToken),
      )
    ) {
      spans.push({ start: index, end: index + nameTokens.length });
    }
  }
  return spans;
}

function entryLocationSpans(
  entry: ReferenceEntry,
  textTokens: string[],
): TokenSpan[] {
  // "Giá heo ngày 25/12" is not about province 25: a code counts only when a
  // chip sends codes and nothing else.
  const phrases =
    entry.code && textTokens.every((token) => /\d/.test(token))
      ? [entry.code, ...locationNames(entry)]
      : locationNames(entry);
  return phrases.flatMap((phrase) => locationPhraseSpans(textTokens, phrase));
}

function locationNames(entry: ReferenceEntry): string[] {
  const names = [entry.name, ...aliasesOf(entry)];
  const short = entry.name
    .replace(/^(Thành phố|Tỉnh|Phường|Xã|Thị trấn|Đặc khu)\s+/i, '')
    .trim();
  if (short && short !== entry.name) names.push(short);
  return names;
}

const SPECIES_STOP_TOKENS: Record<string, true> = {
  rau: true,
  cay: true,
  qua: true,
  trong: true,
  hom: true,
  nay: true,
  vua: true,
  mot: true,
  luong: true,
  toi: true,
  cua: true,
  cho: true,
  va: true,
  la: true,
  co: true,
  muon: true,
  dang: true,
  se: true,
  nha: true,
  tren: true,
  duoi: true,
  thang: true,
  ngay: true,
  nam: true,
};

function speciesTokens(value: string): string[] {
  return normalizeText(value)
    .split(/[^a-z0-9]+/g)
    .filter((token) => token.length >= 3 && !SPECIES_STOP_TOKENS[token]);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function speciesDomain(entry: ReferenceEntry): { domain?: ProductionDomain } {
  const metadata = asRecord(entry.metadata);
  const domain = metadata.domain;
  return domain === 'CROP' || domain === 'LIVESTOCK' || domain === 'AQUA'
    ? { domain }
    : {};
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
