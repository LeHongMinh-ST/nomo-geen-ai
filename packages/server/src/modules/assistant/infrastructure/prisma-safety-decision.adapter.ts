import { Injectable } from '@nestjs/common';
import type { SafetyContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { normalizeText } from '../../../shared/utils/text.util.js';
import type {
  SafetyDecisionPort,
  SafetyEvaluation,
  SafetyEvaluationQuery,
} from '../domain/safety-decision.port.js';

const APPLICATION_NOTE_PATTERN =
  /\b(phun thuoc|thuoc tru|thuoc bao ve|bon phan|hoa chat|khiem khang sinh|tiem vac)\b/;

/**
 * Fallback adapter used until the SafetyDecision module (#27) is merged. It
 * never concludes that produce is safe: it only reports recorded EventLogs
 * and fails closed with structured missing-data reason codes.
 */
@Injectable()
export class PrismaSafetyDecisionAdapter implements SafetyDecisionPort {
  constructor(private readonly prisma: PrismaService) {}

  async evaluatePreHarvest(
    query: SafetyEvaluationQuery,
  ): Promise<SafetyEvaluation> {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const events = await this.prisma.eventLog.findMany({
      where: {
        householdId: query.householdId,
        occurredAt: { gte: since },
        ...(query.unitId ? { unitId: query.unitId } : {}),
        ...(query.siteId ? { siteId: query.siteId } : {}),
      },
      orderBy: { occurredAt: 'desc' },
      take: 20,
    });
    const applicationEvents = events.filter((event) => {
      const payload = asRecord(event.payload);
      const note = typeof payload.note === 'string' ? payload.note : '';
      return APPLICATION_NOTE_PATTERN.test(normalizeText(note));
    });
    if (applicationEvents.length === 0) {
      return {
        available: false,
        verdict: null,
        dataCompleteness: 'MISSING',
        reasonCodes: ['NO_RECORDED_APPLICATION', 'SAFETY_MODULE_UNAVAILABLE'],
        evidenceRefs: [],
        policyVersion: 'safety.not-available.v1',
        message: 'Chưa có dữ liệu đã duyệt để kết luận thời điểm thu hoạch.',
      };
    }
    return {
      available: false,
      verdict: null,
      dataCompleteness: 'PARTIAL',
      reasonCodes: ['NO_WITHHOLD_DATA', 'SAFETY_MODULE_UNAVAILABLE'],
      evidenceRefs: applicationEvents.map((event) => ({
        type: 'EVENT_LOG' as const,
        id: event.id,
      })),
      policyVersion: 'safety.not-available.v1',
      message:
        'Đã có bản ghi sử dụng sản phẩm nhưng chưa có thời gian cách ly đã duyệt; không đủ dữ liệu để kết luận.',
    };
  }

  async getLatestSafetyState(
    _householdId: string,
    _unitIds: string[],
  ): Promise<SafetyContextSnapshot> {
    return {
      available: false,
      reason: 'SAFETY_MODULE_UNAVAILABLE',
      policyVersion: 'safety.not-available.v1',
      windows: [],
      latestCheck: null,
    };
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
