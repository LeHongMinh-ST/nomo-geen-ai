import { z } from 'zod';
import { badRequest, forbidden } from '../../../shared/errors/domain-error.js';
import { normalizeText } from '../../../shared/text/text.util.js';

export interface KnowledgeScope {
  all?: boolean;
  speciesIds?: string[];
  regionCodes?: string[];
}

export interface KnowledgeSource {
  title: string;
  url?: string;
  publisher?: string;
  accessedAt?: string;
}

export interface IpmStep {
  order: number;
  kind: 'CULTURAL' | 'MANUAL' | 'BIOLOGICAL' | 'CHEMICAL';
  instruction: string;
  safety?: {
    dosage?: string;
    safeReentryHours?: number;
    preHarvestDays?: number;
  };
}

export interface KnowledgeContext {
  speciesId?: string;
  regionCode?: string;
  question?: string;
}

/** Only APPROVED items inside their validity window may be ingested/retrieved. */
export function isKnowledgeItemEffective(
  item: { validFrom?: Date | null; validTo?: Date | null },
  now: Date = new Date(),
): boolean {
  if (item.validFrom && item.validFrom > now) return false;
  if (item.validTo && item.validTo < now) return false;
  return true;
}

export const KNOWLEDGE_STATUSES = [
  'DRAFT',
  'REVIEW',
  'APPROVED',
  'RETIRED',
] as const;

const sourcesSchema = z
  .array(
    z.object({
      title: z.string().min(1),
      url: z.string().url().optional(),
      publisher: z.string().optional(),
      accessedAt: z.string().optional(),
    }),
  )
  .min(1, 'Tri thức cần có ít nhất một nguồn tham chiếu.');

export function assertSources(sources: unknown): KnowledgeSource[] {
  const parsed = sourcesSchema.safeParse(sources);
  if (!parsed.success) {
    throw badRequest(
      'KNOWLEDGE_SOURCES_REQUIRED',
      'Tri thức cần có ít nhất một nguồn tham chiếu hợp lệ.',
      parsed.error.issues,
    );
  }
  return parsed.data;
}

export function assertCanApprove(input: {
  authorId: string;
  reviewerId: string;
  status: string;
  sources: unknown;
}): void {
  if (input.authorId === input.reviewerId) {
    throw forbidden(
      'SELF_APPROVAL_FORBIDDEN',
      'Người duyệt phải khác người tạo tri thức.',
    );
  }
  if (input.status !== 'REVIEW') {
    throw badRequest(
      'KNOWLEDGE_NOT_IN_REVIEW',
      'Chỉ tri thức đang chờ duyệt mới được duyệt.',
    );
  }
  assertSources(input.sources);
}

export function scopeMatches(
  scope: KnowledgeScope,
  context: KnowledgeContext,
): boolean {
  if (scope.all) return true;
  if (scope.speciesIds?.length) {
    if (!context.speciesId || !scope.speciesIds.includes(context.speciesId)) {
      return false;
    }
  }
  if (scope.regionCodes?.length) {
    if (
      !context.regionCode ||
      !scope.regionCodes.includes(context.regionCode)
    ) {
      return false;
    }
  }
  return true;
}

/** Smaller number = narrower scope; used to prefer commune/province content. */
export function scopeSpecificity(scope: KnowledgeScope): number {
  if (scope.all) return 100;
  let score = 0;
  if (scope.speciesIds?.length) score += 10;
  if (scope.regionCodes?.length) score += 20;
  return score || 100;
}

/** Generic Vietnamese question glue; ignored so unrelated questions do not match by accident. */
export const SEARCH_STOPWORDS = new Set([
  'xu',
  'ly',
  'the',
  'nao',
  'cho',
  'cua',
  'va',
  'thi',
  'ma',
  'de',
  'nhu',
  'ra',
  'sao',
  'duoc',
  'toi',
  'nhung',
  'voi',
  'trong',
  'nay',
  'do',
  'di',
  'lai',
  'khi',
  'mot',
  'tren',
  'khong',
  'gi',
]);

export function tokenizeForSearch(text: string): string[] {
  return normalizeText(text)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !SEARCH_STOPWORDS.has(token));
}

export function relevanceScore(
  query: string,
  candidate: { title: string; summary: string; content: unknown },
): number {
  const queryTokens = new Set(tokenizeForSearch(query));
  if (queryTokens.size === 0) return 0;
  const haystack = new Set(
    tokenizeForSearch(
      `${candidate.title} ${candidate.summary} ${JSON.stringify(candidate.content)}`,
    ),
  );
  let score = 0;
  for (const token of queryTokens) {
    if (haystack.has(token)) score += 1;
  }
  return score;
}

export function filterDisplayableIpmSteps(steps: IpmStep[]): IpmStep[] {
  return steps.filter((step) => {
    if (step.kind !== 'CHEMICAL') return true;
    return Boolean(
      step.safety?.dosage &&
        step.safety?.safeReentryHours !== undefined &&
        step.safety?.preHarvestDays !== undefined,
    );
  });
}

export function chatTextOfContent(content: unknown): string {
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block);
    } else if (
      typeof block === 'object' &&
      block !== null &&
      'text' in block &&
      typeof block.text === 'string'
    ) {
      parts.push(block.text);
    }
  }
  return parts.join('\n');
}
