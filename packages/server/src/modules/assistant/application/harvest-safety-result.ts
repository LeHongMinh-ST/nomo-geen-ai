import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { hasUnsavedInputApplication } from '../../../shared/context/unsaved-input-application.js';
import type { PrismaService } from '../../../shared/database/prisma.service.js';
import { UNSAVED_SPRAY_ANSWER } from '../../../shared/safety/safety-text.js';
import { SAFETY_CONCLUSION_REFUSAL_ANSWER } from '../../advisory/domain/advisory-policy.js';
import type { SafetyDecisionPort } from '../../safety-decision/domain/safety-decision.port.js';
import { policyAnswer, type RoutedAnswer } from './assistant-reply-support.js';

/** One place for the pre-harvest conclusion and its unsaved-spray guard. */
export async function harvestSafetyResult(
  services: { prisma?: PrismaService; safety: SafetyDecisionPort },
  actor: AuthenticatedActor,
  question: string,
  unitId?: string,
  siteId?: string,
): Promise<RoutedAnswer> {
  if (
    await hasUnsavedInputApplication(services.prisma, actor.householdId, unitId)
  ) {
    return {
      ...policyAnswer(UNSAVED_SPRAY_ANSWER, 'FALLBACK'),
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-safety.v1',
      kbVersion: 'safety:unsaved-application',
    };
  }
  const evaluation = await services.safety.evaluatePreHarvest({
    householdId: actor.householdId,
    question,
    unitId,
    siteId,
  });
  const policyVersion = evaluation.policyVersion || 'safety.unknown.v1';
  if (
    evaluation.available &&
    evaluation.dataCompleteness === 'COMPLETE' &&
    evaluation.verdict &&
    evaluation.verdict !== 'C' &&
    evaluation.safeFrom
  ) {
    const remaining =
      evaluation.remainingDays !== undefined
        ? ` Còn khoảng ${evaluation.remainingDays} ngày.`
        : '';
    return {
      core: {
        kind: 'ANSWER',
        policyVersion,
        answer: {
          text: `Theo dữ liệu đã ghi, có thể thu hoạch an toàn từ ${evaluation.safeFrom}.${remaining}`,
          citations: evaluation.evidenceRefs.map((ref) => ({
            source: 'safety_decision',
            type: ref.type,
            id: ref.id,
          })),
          answerKind: 'GROUNDED',
          modelVersion: 'policy.v1',
          promptVersion: 'assistant-safety.v1',
          kbVersion: `safety:${policyVersion}`,
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-safety.v1',
      kbVersion: `safety:${policyVersion}`,
    };
  }
  if (evaluation.verdict === 'C') {
    return {
      core: {
        kind: 'BLOCKED',
        blockedReason: 'SAFETY_VERDICT_C',
        policyVersion,
        answer: {
          text:
            evaluation.message ??
            'Mình chưa thể nói là thu hoạch được. Bạn chờ hết thời gian cách ly nhé.',
          citations: evaluation.evidenceRefs.map((ref) => ({
            source: 'safety_decision',
            type: ref.type,
            id: ref.id,
          })),
          answerKind: 'REFUSED',
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-safety.v1',
      kbVersion: `safety:${policyVersion}`,
    };
  }
  if (!evaluation.available) {
    return {
      core: {
        kind: 'BLOCKED',
        blockedReason: 'SAFETY_DECISION_UNAVAILABLE',
        policyVersion,
        answer: {
          text: SAFETY_CONCLUSION_REFUSAL_ANSWER,
          citations: [],
          answerKind: 'FALLBACK',
        },
      },
      modelVersion: 'policy.v1',
      promptVersion: 'assistant-safety.v1',
      kbVersion: `safety:${policyVersion}`,
    };
  }
  return {
    core: {
      kind: 'CLARIFY',
      blockedReason: 'SAFETY_DATA_INCOMPLETE',
      policyVersion,
      clarification: {
        question:
          evaluation.message ??
          'Mình chưa rõ tên sản phẩm và thời gian cách ly của lần dùng này. Bạn cho mình biết tên sản phẩm và ngày dùng nhé.',
        options: [
          {
            value: 'record_application',
            label: 'Ghi nhận sản phẩm/ngày phun',
          },
          { value: 'ask_safety', label: 'Hỏi cán bộ khuyến nông' },
        ],
      },
    },
    modelVersion: 'policy.v1',
    promptVersion: 'assistant-safety.v1',
    kbVersion: `safety:${policyVersion}`,
  };
}
