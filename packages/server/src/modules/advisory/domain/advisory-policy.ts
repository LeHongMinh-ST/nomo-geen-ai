import type { AnswerKind } from '@prisma/client';
import { normalizeText } from '../../../shared/utils/text.util.js';

export type QuestionRoute = 'QUESTION' | 'ACTION' | 'SAFETY';

export const FALLBACK_ANSWER =
  'Hiện chưa có dữ liệu đã được duyệt cho câu hỏi này. NomoGreen đã ghi nhận để bổ sung tri thức. Bạn có thể hỏi chuyên gia hoặc khuyến nông địa phương.';

export const ACTION_ESCALATE_ANSWER =
  'Mình không tự ghi dữ liệu từ câu hỏi này. Hãy dùng nút nhập liệu bằng giọng nói để tạo bản nháp, kiểm tra lại rồi xác nhận lưu.';

export const SAFETY_REFUSAL_ANSWER =
  'Câu hỏi về liều thuốc, phun thuốc, bón phân hoặc vắc-xin cần được kiểm tra an toàn trước khi thực hiện. Ứng dụng chưa hỗ trợ kê liều; hãy hỏi cán bộ khuyến nông hoặc đọc kỹ nhãn sản phẩm.';

export interface KnowledgeCitation {
  knowledgeItemId: string;
  version: number;
  title: string;
}

export interface RetrievedKnowledge {
  id: string;
  version: number;
  title: string;
  summary: string;
  excerpt: string;
  kind: string;
}

export function classifyQuestion(question: string): QuestionRoute {
  const normalized = normalizeText(question);
  const safetyPattern =
    /\b(lieu|phun thuoc|thuoc tru|thuoc bao ve|bon phan|vac xin|khang sinh|hoa chat)\b/;
  if (safetyPattern.test(normalized)) return 'SAFETY';
  const actionPattern =
    /\b(ghi|luu|tao|them|nhap)\b.*\b(giup|cho|vao|du lieu|la hoa don|lat lai)\b/;
  if (actionPattern.test(normalized)) return 'ACTION';
  return 'QUESTION';
}

export function validateGroundedAnswer(input: {
  llmAnswer: {
    conclusion: string;
    steps: string[];
    citedKnowledgeIds: string[];
  };
  retrieved: RetrievedKnowledge[];
}): {
  conclusion: string;
  steps: string[];
  citations: KnowledgeCitation[];
} | null {
  const retrievedById = new Map(
    input.retrieved.map((item) => [item.id, item] as const),
  );
  const seen = new Set<string>();
  const citations: KnowledgeCitation[] = [];
  for (const id of input.llmAnswer.citedKnowledgeIds) {
    const item = retrievedById.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    citations.push({
      knowledgeItemId: item.id,
      version: item.version,
      title: item.title,
    });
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

export function answerKindForRoute(route: QuestionRoute): AnswerKind {
  if (route === 'SAFETY') return 'REFUSED';
  if (route === 'ACTION') return 'ESCALATE';
  return 'GROUNDED';
}
