import type {
  OutputType,
  SafetyCheckType,
  SafetyVerdict,
} from '@prisma/client';
import {
  computeSafeFrom,
  type ParsedAppliedAt,
  parseAppliedAt,
} from './safety-time.js';

export const SAFETY_POLICY_VERSION = 'safety.mvp1.1';
export const SAFETY_RULE_PACK_VERSION = 'safety-rules.mvp1';
export const SAFETY_DISCLAIMER =
  'Đánh giá sơ bộ dựa trên thông tin bạn đã ghi, không thay thế xét nghiệm dư lượng.';
export const STANDARDS_DISCLAIMER =
  'Kết quả checklist nội bộ chỉ mang tính tham khảo, không phải chứng nhận.';
export const DEFAULT_STANDARDS_KEY = 'VIETGAP_INTERNAL';
export const DATA_COMPLETENESS_FULL = 100;

export const OUTPUT_TYPES: OutputType[] = [
  'PRODUCE',
  'MEAT',
  'EGG',
  'MILK',
  'AQUA',
];

export const REASON = {
  PRODUCT_REQUIRED: 'PRODUCT_REQUIRED',
  PRODUCT_NOT_FOUND: 'PRODUCT_NOT_FOUND',
  PRODUCT_NOT_APPROVED: 'PRODUCT_NOT_APPROVED',
  OUTPUT_TYPE_REQUIRED: 'OUTPUT_TYPE_REQUIRED',
  TARGET_USE_MISSING: 'TARGET_USE_MISSING',
  WITHHOLD_DAYS_MISSING: 'WITHHOLD_DAYS_MISSING',
  CONTRAINDICATED: 'CONTRAINDICATED',
  APPLIED_AT_REQUIRED: 'APPLIED_AT_REQUIRED',
  WITHHOLD_RULE_APPLIED: 'WITHHOLD_RULE_APPLIED',
  ACTIVE_WITHHOLD_WINDOW: 'ACTIVE_WITHHOLD_WINDOW',
  NO_SAFETY_DATA: 'NO_SAFETY_DATA',
  SAFE_PER_RECORDED_DATA: 'SAFE_PER_RECORDED_DATA',
  MISSING_WITHHOLD_DATA: 'MISSING_WITHHOLD_DATA',
  INPUT_EVENT_MISSING_RULE_DATA: 'INPUT_EVENT_MISSING_RULE_DATA',
  CRITERIA_REQUIRED: 'CRITERIA_REQUIRED',
  CRITERIA_NOT_FOUND: 'CRITERIA_NOT_FOUND',
  CRITERIA_NOT_APPROVED: 'CRITERIA_NOT_APPROVED',
  CRITERIA_EMPTY: 'CRITERIA_EMPTY',
  STANDARDS_ALL_PASSED: 'STANDARDS_ALL_PASSED',
  STANDARDS_DATA_INCOMPLETE: 'STANDARDS_DATA_INCOMPLETE',
  STANDARDS_REQUIREMENT_MISSING: 'STANDARDS_REQUIREMENT_MISSING',
} as const;

export type ReasonCode = (typeof REASON)[keyof typeof REASON];

export interface TargetUseLike {
  id?: string;
  speciesId: string | null;
  outputType: OutputType;
  withholdDays: number | null;
  contraindicated: boolean;
  targetLabel?: string;
  note?: string | null;
}

export interface ProductLike {
  id?: string;
  productKey: string;
  version: number;
  name?: string;
  status: string;
  targetUses: TargetUseLike[];
}

export interface SelectedTargetUse {
  withheld: boolean;
  contraindicated: boolean;
  withholdDays: number | null;
  targetUseIds: string[];
  targetLabel?: string;
  note?: string | null;
  reasonCode?: string;
}

export interface ApplicationEvaluation {
  verdict: SafetyVerdict;
  dataCompleteness: number;
  reasonCodes: string[];
  safeFrom?: Date;
  appliedAt?: Date;
  timePrecision?: 'EXACT' | 'DAY';
  withholdDays?: number | null;
  contraindicated: boolean;
  windowEligible: boolean;
  productKey?: string;
  productVersion?: number;
  outputType?: OutputType;
  targetUse?: SelectedTargetUse;
  evidenceRefs: Array<Record<string, unknown>>;
  details: Record<string, unknown>;
}

export interface EvaluateApplicationInput {
  product: ProductLike | null;
  productKey?: string;
  productVersion?: number;
  outputType?: OutputType;
  speciesId?: string | null;
  appliedAt?: string | null;
  doses?: string[] | null;
  now: Date;
  mode: 'PRE_ACTION' | 'PRE_HARVEST';
}

export function selectTargetUse(
  uses: TargetUseLike[],
  input: { outputType?: OutputType; speciesId?: string | null },
): SelectedTargetUse {
  if (!input.outputType) {
    return {
      withheld: false,
      contraindicated: false,
      withholdDays: null,
      targetUseIds: [],
      reasonCode: REASON.OUTPUT_TYPE_REQUIRED,
    };
  }
  const byOutput = uses.filter((use) => use.outputType === input.outputType);
  const exact = input.speciesId
    ? byOutput.filter((use) => use.speciesId === input.speciesId)
    : [];
  const generic = byOutput.filter((use) => use.speciesId === null);
  const selected = exact.length > 0 ? exact : generic;
  if (selected.length === 0) {
    return {
      withheld: false,
      contraindicated: false,
      withholdDays: null,
      targetUseIds: [],
      reasonCode: REASON.TARGET_USE_MISSING,
    };
  }
  const targetUseIds = selected
    .map((use) => use.id)
    .filter((id): id is string => typeof id === 'string');
  const targetLabel = selected[0]?.targetLabel;
  const note = selected.find((use) => use.note)?.note ?? null;
  if (selected.some((use) => use.contraindicated)) {
    return {
      withheld: false,
      contraindicated: true,
      withholdDays: null,
      targetUseIds,
      targetLabel,
      note,
      reasonCode: REASON.CONTRAINDICATED,
    };
  }
  if (selected.some((use) => use.withholdDays === null)) {
    return {
      withheld: false,
      contraindicated: false,
      withholdDays: null,
      targetUseIds,
      targetLabel,
      note,
      reasonCode: REASON.WITHHOLD_DAYS_MISSING,
    };
  }
  const withholdDays = Math.max(
    ...selected.map((use) => use.withholdDays as number),
  );
  return {
    withheld: withholdDays > 0,
    contraindicated: false,
    withholdDays,
    targetUseIds,
    targetLabel,
    note,
  };
}

export function evaluateApplication(
  input: EvaluateApplicationInput,
): ApplicationEvaluation {
  const evidenceRefs: Array<Record<string, unknown>> = [];
  const reasonCodes: string[] = [];
  let dataCompleteness = 0;

  const product = input.product;
  const productApproved = Boolean(product && product.status === 'APPROVED');
  if (product) {
    evidenceRefs.push({
      type: 'PRODUCT',
      productKey: product.productKey,
      version: product.version,
    });
  }
  if (productApproved) {
    dataCompleteness += 30;
  } else if (product) {
    dataCompleteness += 10;
    reasonCodes.push(REASON.PRODUCT_NOT_APPROVED);
  } else if (input.productKey) {
    dataCompleteness += 5;
    reasonCodes.push(REASON.PRODUCT_NOT_FOUND);
  } else {
    reasonCodes.push(REASON.PRODUCT_REQUIRED);
  }

  const outputType = input.outputType;
  if (outputType) dataCompleteness += 15;
  else reasonCodes.push(REASON.OUTPUT_TYPE_REQUIRED);

  let targetUse: SelectedTargetUse | undefined;
  if (productApproved && outputType) {
    targetUse = selectTargetUse(product?.targetUses ?? [], {
      outputType,
      speciesId: input.speciesId,
    });
    if (targetUse.reasonCode) {
      reasonCodes.push(targetUse.reasonCode);
      if (targetUse.contraindicated) dataCompleteness += 10;
    } else {
      dataCompleteness += 15;
      if (targetUse.withholdDays !== null) dataCompleteness += 20;
    }
    if (targetUse.targetUseIds.length > 0) {
      evidenceRefs.push({
        type: 'PRODUCT_TARGET_USE',
        outputType,
        targetUseIds: targetUse.targetUseIds,
      });
    }
  }

  const parsedAppliedAt: ParsedAppliedAt | null = parseAppliedAt({
    appliedAt: input.appliedAt,
    doses: input.doses,
  });
  if (parsedAppliedAt) {
    dataCompleteness += 20;
  } else {
    reasonCodes.push(REASON.APPLIED_AT_REQUIRED);
  }

  const contraindicated = Boolean(targetUse?.contraindicated);
  const withholdDays = targetUse?.withholdDays ?? null;
  const productOk = productApproved;
  const complete =
    productOk &&
    Boolean(outputType) &&
    Boolean(targetUse) &&
    !targetUse?.reasonCode &&
    withholdDays !== null &&
    !contraindicated &&
    Boolean(parsedAppliedAt);

  let safeFrom: Date | undefined;
  let verdict: SafetyVerdict;
  if (contraindicated) {
    verdict = 'C';
    reasonCodes.push(REASON.CONTRAINDICATED);
  } else if (complete && parsedAppliedAt && withholdDays !== null) {
    safeFrom = computeSafeFrom(parsedAppliedAt.appliedAt, withholdDays);
    if (input.mode === 'PRE_HARVEST') {
      if (input.now.getTime() < safeFrom.getTime()) {
        verdict = 'C';
        reasonCodes.push(REASON.ACTIVE_WITHHOLD_WINDOW);
      } else {
        verdict = 'A';
        reasonCodes.push(REASON.SAFE_PER_RECORDED_DATA);
      }
    } else {
      verdict = 'A';
      reasonCodes.push(REASON.WITHHOLD_RULE_APPLIED);
    }
  } else {
    verdict = 'B';
    if (withholdDays === null && targetUse && !targetUse.reasonCode) {
      reasonCodes.push(REASON.WITHHOLD_DAYS_MISSING);
    }
  }

  const uniqueReasons = [...new Set(reasonCodes)];
  const clampedCompleteness = Math.max(0, Math.min(100, dataCompleteness));
  const windowEligible =
    input.mode === 'PRE_ACTION' &&
    productOk &&
    !contraindicated &&
    targetUse?.reasonCode === undefined &&
    withholdDays !== null &&
    withholdDays > 0 &&
    Boolean(safeFrom);

  return {
    verdict,
    dataCompleteness: complete ? 100 : Math.min(clampedCompleteness, 99),
    reasonCodes: uniqueReasons,
    ...(safeFrom ? { safeFrom } : {}),
    ...(parsedAppliedAt
      ? {
          appliedAt: parsedAppliedAt.appliedAt,
          timePrecision: parsedAppliedAt.timePrecision,
        }
      : {}),
    withholdDays,
    contraindicated,
    windowEligible,
    ...(product
      ? {
          productKey: product.productKey,
          productVersion: product.version,
        }
      : input.productKey
        ? { productKey: input.productKey, productVersion: input.productVersion }
        : {}),
    ...(outputType ? { outputType } : {}),
    ...(targetUse ? { targetUse } : {}),
    evidenceRefs,
    details: {
      productApproved,
      targetLabel: targetUse?.targetLabel ?? null,
      note: targetUse?.note ?? null,
      timePrecision: parsedAppliedAt?.timePrecision ?? null,
      safeFrom: safeFrom ? safeFrom.toISOString() : null,
      dosageGuidanceOmitted: true,
    },
  };
}

export type StandardsItemStatus =
  'Đạt' | 'Thiếu' | 'Cần xác minh' | 'Chưa đủ dữ liệu';

export interface StandardsRequirement {
  key: string;
  title: string;
  description?: string;
  ruleType: string;
}

export interface StandardsCriteriaLike {
  id?: string;
  key: string;
  version: number;
  title: string;
  description?: string;
  requires: unknown;
  status: string;
}

export interface StandardsEvidence {
  scopeSpecified: boolean;
  siteRef?: { siteId: string; farmId: string };
  events: Array<{ id: string; eventType: string }>;
  inputEvents: Array<{
    eventId: string;
    check?: {
      id: string;
      verdict: string;
      reasonCodes: string[];
    } | null;
    window?: {
      id: string;
      safeFrom: Date;
      status: string;
    } | null;
  }>;
  activeWindows: Array<{ id: string; safeFrom: Date }>;
  checks: Array<{ id: string; verdict: string }>;
}

export interface StandardsChecklistItem {
  key: string;
  title: string;
  description?: string;
  status: StandardsItemStatus;
  reasonCodes: string[];
  evidenceRefs: Array<Record<string, unknown>>;
}

export interface StandardsEvaluation {
  verdict: SafetyVerdict;
  dataCompleteness: number;
  reasonCodes: string[];
  checklist: StandardsChecklistItem[];
  evidenceRefs: Array<Record<string, unknown>>;
}

export function parseStandardsRequirements(
  criteria: StandardsCriteriaLike,
): StandardsRequirement[] {
  if (!Array.isArray(criteria.requires)) return [];
  return criteria.requires
    .filter(
      (item): item is StandardsRequirement =>
        typeof item === 'object' &&
        item !== null &&
        'key' in item &&
        'ruleType' in item &&
        typeof item.key === 'string' &&
        typeof item.ruleType === 'string',
    )
    .map((item) => ({
      key: item.key,
      title:
        typeof item.title === 'string' && item.title.trim()
          ? item.title
          : item.key,
      ...(typeof item.description === 'string'
        ? { description: item.description }
        : {}),
      ruleType: item.ruleType,
    }));
}

export function evaluateStandards(
  criteria: StandardsCriteriaLike,
  evidence: StandardsEvidence,
): StandardsEvaluation {
  const requirements = parseStandardsRequirements(criteria);
  const checklist: StandardsChecklistItem[] = requirements.map((requirement) =>
    evaluateStandardsRequirement(requirement, evidence),
  );
  const allRefs = checklist.flatMap((item) => item.evidenceRefs);
  const evidenceRefs = [
    {
      type: 'STANDARDS_CRITERIA',
      key: criteria.key,
      version: criteria.version,
    },
    ...allRefs,
  ];
  if (checklist.length === 0) {
    return {
      verdict: 'B',
      dataCompleteness: 0,
      reasonCodes: [REASON.CRITERIA_EMPTY],
      checklist,
      evidenceRefs,
    };
  }
  const weights: Record<StandardsItemStatus, number> = {
    Đạt: 100,
    'Cần xác minh': 50,
    'Chưa đủ dữ liệu': 25,
    Thiếu: 0,
  };
  const dataCompleteness = Math.round(
    checklist.reduce((sum, item) => sum + weights[item.status], 0) /
      checklist.length,
  );
  const missingItems = checklist.filter((item) => item.status === 'Thiếu');
  const incompleteItems = checklist.filter(
    (item) =>
      item.status === 'Cần xác minh' || item.status === 'Chưa đủ dữ liệu',
  );
  const reasonCodes: string[] = [];
  let verdict: SafetyVerdict = 'A';
  if (missingItems.length > 0) {
    verdict = 'C';
    reasonCodes.push(REASON.STANDARDS_REQUIREMENT_MISSING);
    for (const item of missingItems) {
      reasonCodes.push(REASON.STANDARDS_REQUIREMENT_MISSING, item.key);
    }
  } else if (incompleteItems.length > 0) {
    verdict = 'B';
    reasonCodes.push(REASON.STANDARDS_DATA_INCOMPLETE);
  } else {
    reasonCodes.push(REASON.STANDARDS_ALL_PASSED);
  }
  return {
    verdict,
    dataCompleteness,
    reasonCodes: [...new Set(reasonCodes)],
    checklist,
    evidenceRefs,
  };
}

function evaluateStandardsRequirement(
  requirement: StandardsRequirement,
  evidence: StandardsEvidence,
): StandardsChecklistItem {
  const base = {
    key: requirement.key,
    title: requirement.title,
    ...(requirement.description
      ? { description: requirement.description }
      : {}),
  };
  switch (requirement.ruleType) {
    case 'SITE_RECORD': {
      if (evidence.siteRef) {
        return {
          ...base,
          status: 'Đạt',
          reasonCodes: [],
          evidenceRefs: [
            { type: 'SITE', id: evidence.siteRef.siteId },
            { type: 'FARM', id: evidence.siteRef.farmId },
          ],
        };
      }
      if (evidence.scopeSpecified) {
        return {
          ...base,
          status: 'Thiếu',
          reasonCodes: ['SITE_RECORD_MISSING'],
          evidenceRefs: [],
        };
      }
      return {
        ...base,
        status: evidence.events.length > 0 ? 'Cần xác minh' : 'Chưa đủ dữ liệu',
        reasonCodes: ['SCOPE_REQUIRED'],
        evidenceRefs: [],
      };
    }
    case 'JOURNAL_EVENT': {
      if (evidence.events.length > 0) {
        return {
          ...base,
          status: 'Đạt',
          reasonCodes: [],
          evidenceRefs: evidence.events.map((event) => ({
            type: 'EVENT_LOG',
            id: event.id,
          })),
        };
      }
      return {
        ...base,
        status: 'Chưa đủ dữ liệu',
        reasonCodes: ['JOURNAL_EMPTY'],
        evidenceRefs: [],
      };
    }
    case 'INPUT_SAFETY': {
      if (evidence.inputEvents.length === 0) {
        return {
          ...base,
          status: 'Chưa đủ dữ liệu',
          reasonCodes: ['NO_INPUT_APPLICATION'],
          evidenceRefs: [],
        };
      }
      const refs: Array<Record<string, unknown>> = [];
      let allApproved = true;
      for (const input of evidence.inputEvents) {
        refs.push({ type: 'EVENT_LOG', id: input.eventId });
        if (input.check) {
          refs.push({ type: 'SAFETY_CHECK', id: input.check.id });
        }
        if (input.check?.verdict !== 'A') {
          allApproved = false;
        }
      }
      return {
        ...base,
        status: allApproved ? 'Đạt' : 'Cần xác minh',
        reasonCodes: allApproved ? [] : ['INPUT_SAFETY_NEEDS_VERIFICATION'],
        evidenceRefs: refs,
      };
    }
    case 'NO_ACTIVE_WITHHOLD': {
      if (evidence.activeWindows.length > 0) {
        return {
          ...base,
          status: 'Thiếu',
          reasonCodes: ['ACTIVE_WITHHOLD_WINDOW'],
          evidenceRefs: evidence.activeWindows.map((window) => ({
            type: 'SAFETY_WINDOW',
            id: window.id,
            safeFrom: window.safeFrom.toISOString(),
          })),
        };
      }
      if (evidence.inputEvents.length > 0 || evidence.checks.length > 0) {
        return {
          ...base,
          status: 'Đạt',
          reasonCodes: [],
          evidenceRefs: evidence.checks.map((check) => ({
            type: 'SAFETY_CHECK',
            id: check.id,
          })),
        };
      }
      return {
        ...base,
        status: 'Chưa đủ dữ liệu',
        reasonCodes: ['NO_SAFETY_HISTORY'],
        evidenceRefs: [],
      };
    }
    default:
      return {
        ...base,
        status: 'Cần xác minh',
        reasonCodes: ['RULE_TYPE_UNSUPPORTED'],
        evidenceRefs: [],
      };
  }
}

export function assertCheckTypeSupported(type: string): SafetyCheckType {
  if (type === 'PRE_ACTION' || type === 'PRE_HARVEST' || type === 'STANDARDS') {
    return type;
  }
  return 'PRE_ACTION';
}
