import { createHash } from 'node:crypto';
import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { sha256Hex } from '../../../shared/text/text.util.js';

export interface AnswerCacheEntry {
  conclusion: string;
  steps: string[];
  citedKnowledgeIds: string[];
  citedChunkIds?: string[];
  modelVersion: string;
  promptVersion: string;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 500;

/**
 * In-process cache for general knowledge answers.
 * ponytail: per-process Map; move to shared storage only if hit rate justifies
 * invalidation across multiple API processes.
 */
export class AnswerCache {
  private readonly entries = new Map<
    string,
    { value: AnswerCacheEntry; expiresAt: number }
  >();

  constructor(
    private readonly options: {
      ttlMs?: number;
      maxEntries?: number;
      now?: () => number;
    } = {},
  ) {}

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  get(key: string): AnswerCacheEntry | null {
    const item = this.entries.get(key);
    if (!item) return null;
    if (item.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    return item.value;
  }

  set(key: string, value: AnswerCacheEntry): void {
    const ttlMs = this.options.ttlMs ?? DEFAULT_TTL_MS;
    const maxEntries = this.options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
    while (this.entries.size > maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  get size(): number {
    return this.entries.size;
  }
}

const OWN_GARDEN =
  /\b(?:cua (?:toi|minh|em)|nha (?:toi|minh|em)|vuon (?:toi|minh|em|nha)|luong (?:toi|minh|em|nha)|ao (?:toi|minh|em|nha)|chuong (?:toi|minh|em|nha)|(?:toi|minh|em) (?:dang |vua |da )?(?:trong|nuoi|bon|phun|tuoi)|ho so (?:cua )?(?:toi|minh|em))\b/;
const TIME_WORDS =
  /\b(?:hom nay|hom qua|hom kia|ngay mai|mai|tuan nay|tuan sau|thang nay|thang sau|mua nay|mua vu nay|nam nay|bay gio|hien tai|luc nay|sang nay|chieu nay|toi nay)\b/;

function normalizeQuestion(question: string): string {
  return question
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:()[\]{}"'“”‘’…]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A question is general only when every dependency on household/date/photo is absent. */
export function isGeneralQuestion(
  question: string,
  input: {
    snapshot?: ContextSnapshot;
    speciesIds?: string[];
    diagnosis?: unknown;
    hasPhoto?: boolean;
  },
): boolean {
  if (input.diagnosis || input.hasPhoto) return false;
  const normalized = question.normalize('NFC').toLowerCase();
  const plain = normalized
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (OWN_GARDEN.test(plain) || TIME_WORDS.test(plain)) return false;
  if (/\b(?:anh|hinh|chup|vua chup|toi gui)\b/.test(plain)) return false;
  const activeUnits =
    input.snapshot?.units?.filter((unit) => unit.status === 'ACTIVE') ?? [];
  const askedSpecies = new Set(input.speciesIds ?? []);
  for (const unit of activeUnits) {
    if (unit.speciesId && askedSpecies.has(unit.speciesId)) return false;
    const label = (unit.speciesLabel ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (label && plain.includes(label)) return false;
  }
  return true;
}

export function knowledgeFingerprint(
  knowledge: Array<{
    id: string;
    version: number;
    chunkId?: string;
    excerpt: string;
  }>,
): string {
  const hash = createHash('sha256');
  for (const item of knowledge) {
    hash.update(`${item.id}@${item.version}:${item.chunkId ?? ''}\n`);
    hash.update(item.excerpt);
    hash.update('\n');
  }
  return hash.digest('hex');
}

export function answerCacheKey(input: {
  question: string;
  speciesIds?: string[];
  regionCode?: string;
  communeCode?: string;
  knowledge: Array<{
    id: string;
    version: number;
    chunkId?: string;
    excerpt: string;
  }>;
}): string {
  return sha256Hex(
    JSON.stringify({
      question: normalizeQuestion(input.question),
      speciesIds: [...(input.speciesIds ?? [])].sort(),
      regionCode: input.regionCode ?? null,
      communeCode: input.communeCode ?? null,
      knowledge: knowledgeFingerprint(input.knowledge),
    }),
  );
}
