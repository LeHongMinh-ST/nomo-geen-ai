import type { AnswerKind } from '@prisma/client';
import {
  drugNames,
  recommendsChemicalUse,
  unsafeAiTextReason,
} from '../../../shared/safety/ai-output-safety.js';
import {
  chemicalUseSignals,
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
  'Mình chưa có thông tin chắc chắn để trả lời câu này. Bạn hỏi cán bộ khuyến nông hoặc thú y ở xã nhé.';

export const ACTION_ESCALATE_ANSWER =
  'Đây là câu hỏi nên mình chưa ghi gì. Nếu muốn ghi việc, bạn kể việc đã làm, xem lại rồi bấm lưu nhé.';

export const SAFETY_REFUSAL_ANSWER =
  'Mình không kê liều thuốc. Bạn chỉ dùng loại được phép, làm đúng theo nhãn trên bao bì, hoặc hỏi cán bộ khuyến nông, thú y ở xã nhé.';

export const SAFETY_CONCLUSION_REFUSAL_ANSWER =
  'Mình chưa đủ thông tin để nói bao giờ thu hoạch được. Bạn xem lại tên thuốc và ngày dùng đã ghi, hoặc hỏi cán bộ khuyến nông, thú y.';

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
  // "100 g cám mỗi con" is feed, not a dose: only an answer that touches drugs
  // or fertilizer must take every amount from the source.
  if (touchesChemicals([conclusion, ...steps].join('\n'))) {
    if (!dosesGrounded(conclusion, citedItems)) return null;
    return {
      conclusion,
      steps: steps.filter((step) => dosesGrounded(step, citedItems)),
      citations,
    };
  }
  return {
    conclusion,
    steps,
    citations,
  };
}

export function asksForTreatment(question: string): boolean {
  return /\b(chua|tri|dieu tri|xu ly|khac phuc|phong|phong tru|phong ngua|lam sao|lam gi|the nao)\b/.test(
    normalizeText(question),
  );
}

/** "Lần" and "đất pha cát" must not count, so accents are kept. */
const CHEMICAL_CONTEXT =
  /(?<!\p{L})(?:phun|xịt|pha(?!\s+cát)|tiêm|thuốc|hóa chất|hoá chất|hoạt chất|kháng sinh|vắc[ -]?xin|vaccine|chế phẩm|nồng độ|liều|dung dịch|bón|phân\s+(?:đạm|lân|kali)|npk|urê|ure|vôi|sát trùng|khử trùng)(?!\p{L})/iu;

/** Text without accents cannot be told apart, so it gets the strict check. */
function touchesChemicals(text: string): boolean {
  const said = text.normalize('NFC');
  return CHEMICAL_CONTEXT.test(said) || !/[^ -~\s]/.test(said);
}

function dosesGrounded(
  line: string,
  citedItems: RetrievedKnowledge[],
): boolean {
  const answerTokens = chemicalUseSignals(line).doses;
  if (answerTokens.length === 0) return true;
  const sourceTokens = new Set<string>();
  for (const item of citedItems) {
    for (const token of chemicalUseSignals(
      `${item.title}\n${item.summary}\n${item.excerpt}`,
    ).doses) {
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
