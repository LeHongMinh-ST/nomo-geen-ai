import type { AnswerKind } from '@prisma/client';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
} from '../../../shared/safety/safety-text.js';
import { normalizeText } from '../../../shared/text/text.util.js';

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
}): {
  conclusion: string;
  steps: string[];
  citations: KnowledgeCitation[];
} | null {
  const retrievedById = new Map<string, RetrievedKnowledge>();
  const retrievedByChunkId = new Map<string, RetrievedKnowledge>();
  for (const item of input.retrieved) {
    if (!retrievedById.has(item.id)) retrievedById.set(item.id, item);
    if (item.chunkId) retrievedByChunkId.set(item.chunkId, item);
  }
  const seen = new Set<string>();
  const citations: KnowledgeCitation[] = [];
  const citedChunkIds = input.llmAnswer.citedChunkIds ?? [];
  if (citedChunkIds.length > 0) {
    for (const chunkId of citedChunkIds) {
      const item = retrievedByChunkId.get(chunkId);
      if (!item) continue;
      const key = `${item.id}@${item.version}:${item.chunkId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      citations.push(citationFor(item, item.chunkId));
    }
  } else {
    for (const id of input.llmAnswer.citedKnowledgeIds) {
      const item = retrievedById.get(id);
      if (!item) continue;
      const key = `${item.id}@${item.version}:${item.chunkId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      citations.push(citationFor(item, item.chunkId));
    }
  }
  if (citations.length === 0) return null;
  const conclusion = input.llmAnswer.conclusion.trim();
  if (!conclusion) return null;
  return {
    conclusion,
    steps: input.llmAnswer.steps
      .map((step) => step.trim())
      .filter(Boolean)
      .slice(0, 3),
    citations,
  };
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
    ...(item.scope ? { scope: item.scope } : {}),
    ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
  };
}

export function answerKindForRoute(route: QuestionRoute): AnswerKind {
  if (route === 'SAFETY') return 'REFUSED';
  if (route === 'ACTION') return 'ESCALATE';
  return 'GROUNDED';
}
