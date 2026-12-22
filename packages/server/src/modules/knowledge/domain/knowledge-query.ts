import { chatTextOfContent } from '../../../shared/text/content-text.js';
import {
  isKnowledgeNamedIn,
  type KnowledgeScope,
  relevanceScore,
  scopeCommuneCodes,
  scopeMatches,
  scopeProvinceCodes,
  scopeSpecificity,
} from './knowledge.js';
import type { KnowledgeSearchQuery } from './knowledge-search.port.js';

export interface KnowledgeQueryItem {
  id: string;
  title: string;
  summary: string;
  content: unknown;
  scope: unknown;
  version?: number;
}

function scopeOf(scope: unknown): KnowledgeScope {
  return scope as KnowledgeScope;
}

function isInQueryScope(
  item: { title: string; content: unknown; scope: unknown },
  query: KnowledgeSearchQuery,
): boolean {
  const scope = scopeOf(item.scope);
  const region = {
    regionCode: query.regionCode,
    communeCode: query.communeCode,
    question: query.question,
  };
  const matchesAny = (speciesIds: string[]) =>
    speciesIds.some((speciesId) =>
      scopeMatches(scope, { ...region, speciesId }),
    );
  if (!scope.speciesIds?.length) return scopeMatches(scope, region);
  if (query.speciesIds?.length) return matchesAny(query.speciesIds);
  if (query.unknownSpecies) return false;
  return (
    matchesAny(query.likelySpeciesIds ?? []) ||
    (scopeMatches({ ...scope, speciesIds: undefined }, region) &&
      isKnowledgeNamedIn(query.question, item))
  );
}

/** Filter approved items by query scope and attach their scope specificity. */
export function prepareKnowledgeQueryItems<T extends KnowledgeQueryItem>(
  items: T[],
  query: KnowledgeSearchQuery,
): Array<{ item: T; specificity: number }> {
  return items
    .filter((item) => isInQueryScope(item, query))
    .map((item) => ({
      item,
      specificity: scopeSpecificity(scopeOf(item.scope)),
    }));
}

/** Deterministic fallback ranking and excerpt used when chunk index has no hits. */
export function rankKnowledgeFallback<T extends KnowledgeQueryItem>(
  items: T[],
  question: string,
  limit: number,
  specificityByItem?: ReadonlyMap<string, number>,
): Array<{ item: T; score: number; specificity: number; excerpt: string }> {
  return items
    .map((item) => ({
      item,
      score: relevanceScore(question, {
        title: item.title,
        summary: item.summary,
        content: item.content,
      }),
      specificity:
        specificityByItem?.get(item.id) ??
        scopeSpecificity(scopeOf(item.scope)),
    }))
    .filter((entry) => entry.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.specificity - right.specificity ||
        (right.item.version ?? 0) - (left.item.version ?? 0),
    )
    .slice(0, limit)
    .map((entry) => ({
      ...entry,
      excerpt:
        `${entry.item.summary}\n${chatTextOfContent(entry.item.content)}`.trim(),
    }));
}

/** Province/commune codes used by advisory citation scope checks. */
export function knowledgeScopeCodes(scope: KnowledgeScope): {
  provinceCodes: string[];
  communeCodes: string[];
} {
  return {
    provinceCodes: scopeProvinceCodes(scope),
    communeCodes: scopeCommuneCodes(scope),
  };
}
