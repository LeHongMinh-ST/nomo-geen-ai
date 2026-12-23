import type { AnswerKind } from '@prisma/client';
import {
  drugNames,
  recommendsChemicalUse,
  unsafeAiTextReason,
} from '../../../shared/safety/ai-output-safety.js';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
} from '../../../shared/safety/safety-text.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import {
  type KnowledgeScope,
  type KnowledgeSource,
} from '../../knowledge/domain/knowledge.js';
import { knowledgeScopeCodes } from '../../knowledge/domain/knowledge-query.js';

export const ADVISORY_POLICY_VERSION = 'advisory.policy.v1';

export type QuestionRoute = 'QUESTION' | 'SAFETY_CHECK' | 'ACTION' | 'SAFETY';

export const FALLBACK_ANSWER =
  'Hiện chưa có dữ liệu đã được duyệt cho câu hỏi này. NomoGreen đã ghi nhận để bổ sung tri thức. Bạn có thể hỏi chuyên gia hoặc khuyến nông địa phương.';

export const ACTION_ESCALATE_ANSWER =
  'Mình không tự ghi dữ liệu từ câu hỏi này. Hãy dùng nút nhập liệu bằng giọng nói để tạo bản nháp, kiểm tra lại rồi xác nhận lưu.';

export const SAFETY_REFUSAL_ANSWER =
  'Mình không kê liều, phác đồ hay hướng dẫn sử dụng thuốc/hóa chất ngoài danh mục đã duyệt. Hãy hỏi cán bộ khuyến nông hoặc đọc kỹ nhãn sản phẩm đã được duyệt.';

export const SAFETY_CONCLUSION_REFUSAL_ANSWER =
  'Mình chưa có đủ dữ liệu đã duyệt để kết luận thời điểm thu hoạch. Hãy kiểm tra sản phẩm/ngày phun đã ghi hoặc hỏi cán bộ khuyến nông.';

export interface KnowledgeCitation {
  knowledgeItemId: string;
  version: number;
  title: string;
  chunkId?: string;
  kind?: string;
  sources?: KnowledgeSource[];
  scope?: Record<string, unknown>;
  updatedAt?: string;
}

export interface RetrievedKnowledge {
  id: string;
  version: number;
  title: string;
  summary: string;
  excerpt: string;
  kind: string;
  chunkId?: string;
  status?: string;
  sources?: KnowledgeSource[];
  scope?: Record<string, unknown>;
  updatedAt?: string;
}

export function classifyQuestion(question: string): QuestionRoute {
  if (isPrescriptionRequest(question)) return 'SAFETY';
  const normalized = normalizeText(question);
  const actionPattern =
    /\b(ghi|luu|tao|them|nhap)\b.*\b(giup|cho|vao|du lieu|la hoa don|lat lai)\b/;
  if (actionPattern.test(normalized)) return 'ACTION';
  if (isApplicationConsequenceQuestion(question)) return 'SAFETY_CHECK';
  return 'QUESTION';
}

export function validateGroundedAnswer(input: {
  llmAnswer: {
    conclusion: string;
    steps: string[];
    citedKnowledgeIds: string[];
    citedChunkIds?: string[];
  };
  retrieved: RetrievedKnowledge[];
  location?: { regionCode?: string; communeCode?: string };
}): {
  conclusion: string;
  steps: string[];
  citations: KnowledgeCitation[];
} | null {
  const retrievedById = new Map<string, RetrievedKnowledge>();
  const retrievedByChunkId = new Map<string, RetrievedKnowledge>();
  for (const item of input.retrieved) {
    if (item.status && item.status !== 'APPROVED') continue;
    if (
      input.location &&
      item.scope &&
      !scopeMatchesLocation(item.scope as KnowledgeScope, input.location)
    ) {
      continue;
    }
    if (!retrievedById.has(item.id)) retrievedById.set(item.id, item);
    if (item.chunkId) retrievedByChunkId.set(item.chunkId, item);
  }
  const seen = new Set<string>();
  const citations: KnowledgeCitation[] = [];
  const citedItems: RetrievedKnowledge[] = [];
  const citedChunkIds = input.llmAnswer.citedChunkIds ?? [];
  if (citedChunkIds.length > 0) {
    for (const chunkId of citedChunkIds) {
      const item = retrievedByChunkId.get(chunkId);
      if (!item) continue;
      const key = `${item.id}@${item.version}:${item.chunkId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      citedItems.push(item);
      citations.push(citationFor(item, item.chunkId));
    }
  } else {
    for (const id of input.llmAnswer.citedKnowledgeIds) {
      const item = retrievedById.get(id);
      if (!item) continue;
      const key = `${item.id}@${item.version}:${item.chunkId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      citedItems.push(item);
      citations.push(citationFor(item, item.chunkId));
    }
  }
  if (citations.length === 0) return null;
  // Chemicals need a cited source that names them, as doses do.
  const source = citedItems
    .map((item) => `${item.title}\n${item.summary}\n${item.excerpt}`)
    .join('\n');
  const sourceNames = new Set(drugNames(source));
  const chemicalGrounded = recommendsChemicalUse(source);
  const isSafe = (line: string) => {
    const reason = unsafeAiTextReason(line);
    if (reason && reason !== 'DRUG_NAME') return false;
    return (
      drugNames(line).every((name) => sourceNames.has(name)) &&
      (chemicalGrounded || !recommendsChemicalUse(line))
    );
  };
  const conclusion = input.llmAnswer.conclusion.trim();
  if (!conclusion || !isSafe(conclusion)) return null;
  const steps = input.llmAnswer.steps
    .map((step) => step.trim())
    .filter((step) => step && isSafe(step))
    .slice(0, 3);
  if (!answerDosesGrounded(conclusion, steps, citedItems)) return null;
  return {
    conclusion,
    steps,
    citations,
  };
}

/** Chemical use written for one crop must not be passed on to another. */
export function mentionsChemicalUse(lines: string[]): boolean {
  const text = lines.join('\n');
  return (
    doseTokens(text).length > 0 ||
    /\b(phun|hoat chat|thuoc (?:tru|diet|dac tri|goc|hoa hoc|bao ve|bvtv))\b/.test(
      normalizeText(text),
    )
  );
}

export function asksForTreatment(question: string): boolean {
  return /\b(chua|tri|dieu tri|xu ly|khac phuc|phong|phong tru|phong ngua|lam sao|lam gi|the nao)\b/.test(
    normalizeText(question),
  );
}

const DOSE_UNIT_SOURCE =
  'ml|lit|l|kg|g|gam|mg|goi|chai|binh|nap|thia|muong|bao|tan';
const DOSE_TOKEN_PATTERN = new RegExp(
  `\\b(\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+\\s*\\/\\s*\\d+|\\d+(?:[.,]\\d+)?)\\s*(${DOSE_UNIT_SOURCE})\\b`,
  'g',
);

function canonicalDoseNumber(raw: string): string {
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(raw.replace(/\s+/g, ' '));
  if (fraction?.[1] && fraction[2]) {
    const denominator = Number(fraction[2]);
    if (!denominator) return raw;
    return String(Number((Number(fraction[1]) / denominator).toFixed(4)));
  }
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(raw)) {
    return String(Number(raw.replace(/\./g, '').replace(',', '.')));
  }
  return String(Number(raw.replace(',', '.')));
}

function canonicalDoseUnit(unit: string): string {
  if (unit === 'lit' || unit === 'l') return 'l';
  if (unit === 'gam' || unit === 'g') return 'g';
  return unit;
}

function doseTokens(text: string): string[] {
  const normalized = normalizeText(text);
  const tokens: string[] = [];
  for (const match of normalized.matchAll(DOSE_TOKEN_PATTERN)) {
    const rawNumber = match[1];
    const rawUnit = match[2];
    if (!rawNumber || !rawUnit) continue;
    const number = canonicalDoseNumber(rawNumber);
    if (number === 'NaN') continue;
    tokens.push(`${number}${canonicalDoseUnit(rawUnit)}`);
  }
  return tokens;
}

function answerDosesGrounded(
  conclusion: string,
  steps: string[],
  citedItems: RetrievedKnowledge[],
): boolean {
  const answerTokens = doseTokens([conclusion, ...steps].join('\n'));
  if (answerTokens.length === 0) return true;
  const sourceTokens = new Set<string>();
  for (const item of citedItems) {
    for (const token of doseTokens(
      `${item.title}\n${item.summary}\n${item.excerpt}`,
    )) {
      sourceTokens.add(token);
    }
  }
  return answerTokens.every((token) => sourceTokens.has(token));
}

function scopeMatchesLocation(
  scope: KnowledgeScope,
  location: { regionCode?: string; communeCode?: string },
): boolean {
  const { provinceCodes, communeCodes } = knowledgeScopeCodes(scope);
  if (provinceCodes.length > 0) {
    if (!location.regionCode || !provinceCodes.includes(location.regionCode)) {
      return false;
    }
  }
  if (communeCodes.length > 0) {
    if (!location.communeCode || !communeCodes.includes(location.communeCode)) {
      return false;
    }
  }
  return true;
}

function citationFor(
  item: RetrievedKnowledge,
  chunkId?: string,
): KnowledgeCitation {
  return {
    knowledgeItemId: item.id,
    version: item.version,
    title: item.title,
    ...(chunkId ? { chunkId } : {}),
    ...(item.kind ? { kind: item.kind } : {}),
    ...(item.sources?.length ? { sources: item.sources } : {}),
    ...(item.scope ? { scope: item.scope } : {}),
    ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
  };
}

function scopeStringCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((code) => (typeof code === 'string' ? code.trim() : ''))
    .filter((code) => code.length > 0);
}

function rawProvinceCodes(scope: Record<string, unknown>): string[] {
  const preferred = scopeStringCodes(scope.provinceCodes);
  return preferred.length > 0 ? preferred : scopeStringCodes(scope.regionCodes);
}

export function isNationalScope(scope?: Record<string, unknown>): boolean {
  if (!scope) return false;
  if (scope.all === true) return true;
  return (
    scopeStringCodes(scope.communeCodes).length === 0 &&
    rawProvinceCodes(scope).length === 0
  );
}

/** Human-readable scope label naming the data level: xã/tỉnh/toàn quốc. */
export function describeKnowledgeScope(
  scope?: Record<string, unknown>,
): string {
  if (!scope) return 'phạm vi đã duyệt';
  const communes = scopeStringCodes(scope.communeCodes);
  const provinces = rawProvinceCodes(scope);
  const species = scopeStringCodes(scope.speciesIds);
  const parts: string[] = [];
  if (scope.all === true || (communes.length === 0 && provinces.length === 0)) {
    parts.push('toàn quốc');
  }
  if (communes.length > 0) parts.push(`cấp xã (${communes.join(', ')})`);
  if (provinces.length > 0) parts.push(`cấp tỉnh (${provinces.join(', ')})`);
  if (species.length > 0) parts.push(`loài (${species.join(', ')})`);
  return parts.length > 0 ? parts.join(', ') : 'phạm vi đã duyệt';
}

export function answerKindForRoute(route: QuestionRoute): AnswerKind {
  if (route === 'SAFETY') return 'REFUSED';
  if (route === 'ACTION') return 'ESCALATE';
  return 'GROUNDED';
}
