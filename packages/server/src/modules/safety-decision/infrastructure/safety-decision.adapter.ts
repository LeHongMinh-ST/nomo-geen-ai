import { Injectable } from '@nestjs/common';
import type { SafetyContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { ProductCatalogService } from '../../knowledge/application/product-catalog.service.js';
import { SafetyDecisionService } from '../application/safety-decision.service.js';
import type {
  RecordedAnswer,
  SafetyDataCompleteness,
  SafetyDecisionPort,
  SafetyEvaluation,
  SafetyEvaluationQuery,
  SafetyEvidenceRef,
} from '../domain/safety-decision.port.js';
import {
  REASON,
  SAFETY_POLICY_VERSION,
  STANDARDS_DISCLAIMER,
} from '../domain/safety-policy.js';

@Injectable()
export class SafetyDecisionAdapter implements SafetyDecisionPort {
  constructor(
    private readonly safety: SafetyDecisionService,
    private readonly products: ProductCatalogService,
  ) {}

  async evaluatePreHarvest(
    query: SafetyEvaluationQuery,
  ): Promise<SafetyEvaluation> {
    const answer = await this.safety.answerHarvestQuestion(query.householdId, {
      question: query.question,
      unitId: query.unitId,
      siteId: query.siteId,
    });
    const dataCompleteness: SafetyDataCompleteness =
      answer.status === 'GROUNDED'
        ? 'COMPLETE'
        : answer.reasonCodes.includes(REASON.NO_SAFETY_DATA)
          ? 'MISSING'
          : 'PARTIAL';
    const evidenceRefs: SafetyEvidenceRef[] = [];
    for (const ref of answer.evidenceRefs) {
      const type = ref.type;
      const id = ref.id;
      if (
        typeof id === 'string' &&
        (type === 'EVENT_LOG' ||
          type === 'SAFETY_WINDOW' ||
          type === 'SAFETY_CHECK')
      ) {
        evidenceRefs.push({ type, id });
      }
    }
    return {
      available: true,
      verdict: answer.verdict,
      dataCompleteness,
      ...(answer.safeFrom
        ? {
            safeFrom: answer.safeFrom.toISOString(),
            remainingDays: answer.remainingDays ?? 0,
          }
        : {}),
      reasonCodes: answer.reasonCodes,
      evidenceRefs,
      policyVersion: answer.policyVersion,
      message: answer.answerText,
    };
  }

  async reviewStandards(input: {
    householdId: string;
    accountId: string;
    unitId: string;
    unitLabel: string;
  }): Promise<RecordedAnswer> {
    const check = await this.safety.evaluateCheck(input, {
      checkType: 'STANDARDS',
      unitId: input.unitId,
    });
    const items = check.checklist ?? [];
    const titles = (passed: boolean) =>
      items
        .filter((item) => (item.status === 'Đạt') === passed)
        .map((item) =>
          passed ? item.title : `${item.title} (${item.status.toLowerCase()})`,
        )
        .join('; ');
    const passed = items.filter((item) => item.status === 'Đạt').length;
    const text =
      items.length === 0
        ? `Mình chưa có bộ tiêu chí đã duyệt để rà soát ${input.unitLabel}.`
        : [
            `${input.unitLabel}: hồ sơ đã ghi đạt ${passed}/${items.length} tiêu chí trong bộ rà soát VietGAP nội bộ.`,
            passed > 0 ? `Đã có: ${titles(true)}.` : '',
            passed < items.length ? `Cần bổ sung: ${titles(false)}.` : '',
          ]
            .filter(Boolean)
            .join('\n');
    return {
      text: `${text}\n${STANDARDS_DISCLAIMER}`,
      citations: [
        { source: 'safety_decision', type: 'SAFETY_CHECK', id: check.checkId },
      ],
      policyVersion: check.policyVersion,
    };
  }

  async reviewProduct(input: {
    householdId: string;
    unitId: string;
    unitLabel: string;
    productText: string;
  }): Promise<RecordedAnswer | null> {
    const product = await this.products.findApprovedProductByText(
      input.productText,
    );
    if (!product) return null;
    // Only a question: nothing is applied, so no check is recorded.
    const { decision } = await this.safety.evaluateForCapture(
      input.householdId,
      { unitId: input.unitId, productKey: product.productKey },
    );
    const use = decision.targetUse;
    const text = decision.contraindicated
      ? `${product.name} không phù hợp cho ${input.unitLabel}: nhãn đã duyệt chống chỉ định.${use?.note ? ` ${use.note}` : ''}`
      : use && !use.reasonCode
        ? `${product.name} dùng được cho ${input.unitLabel} theo danh mục đã duyệt.${use.withholdDays === null ? ' Chưa có thời gian cách ly, bạn xem trên nhãn trước khi dùng.' : ` Sau khi dùng cần cách ly ${use.withholdDays} ngày trước khi thu hoạch.`}`
        : `${product.name} có trong danh mục đã duyệt nhưng chưa có quy định cho ${input.unitLabel}, nên mình chưa thể nói là phù hợp. Bạn xem nhãn có ghi loại cây/con này không.`;
    return {
      text: `${text} Bạn dùng đúng theo nhãn và báo mình ghi lại ngày dùng nhé.`,
      citations: [
        { source: 'product_catalog', type: 'PRODUCT', id: product.id },
      ],
      policyVersion: SAFETY_POLICY_VERSION,
    };
  }

  async getLatestSafetyState(
    householdId: string,
    unitIds: string[],
  ): Promise<SafetyContextSnapshot> {
    const state = await this.safety.getLatestSafetyState(householdId, unitIds);
    return state;
  }
}
