import { Injectable } from '@nestjs/common';
import type { DiagnosisStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { resolvedSpeciesIdOfSubjectRef } from '../domain/diagnosis.js';
import {
  type ConversationDiagnosisView,
  DEFAULT_HEALTH_CASES_LIMIT,
  type DiagnosisHealthCaseView,
  type DiagnosisHealthReadPort,
  type DiagnosisHealthRiskLevel,
  type DiagnosisHealthSummaryView,
  type DiagnosisHealthView,
} from '../domain/diagnosis-health.port.js';

const CONVERSATION_CASES_LIMIT = 3;

const statusCountKeys: DiagnosisStatus[] = [
  'DRAFT',
  'QUALITY_CHECK',
  'ANALYZING',
  'COMPLETED',
  'NEEDS_RETAKE',
  'FAILED',
];

@Injectable()
export class PrismaDiagnosisHealthReader implements DiagnosisHealthReadPort {
  constructor(private readonly prisma: PrismaService) {}

  async listConversationCases(
    householdId: string,
    conversationId: string,
  ): Promise<ConversationDiagnosisView[]> {
    const rows = await this.prisma.diagnosisCase.findMany({
      where: { householdId, originConversationId: conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: CONVERSATION_CASES_LIMIT,
      include: { candidates: { orderBy: { rank: 'asc' } } },
    });
    return rows.map((row) => {
      const candidate =
        row.status === 'COMPLETED'
          ? (row.candidates.find(
              (item) => item.id === row.selectedCandidateId,
            ) ?? row.candidates[0])
          : undefined;
      const speciesId = resolvedSpeciesIdOfSubjectRef(row.subjectRef);
      return {
        caseId: row.id,
        createdAt: row.createdAt,
        ...(candidate
          ? { label: candidate.label, confidence: candidate.confidence }
          : {}),
        ...(candidate?.profileId ? { profileId: candidate.profileId } : {}),
        ...(speciesId ? { speciesId } : {}),
      };
    });
  }

  async getHouseholdHealth(
    householdId: string,
    options: { limit?: number } = {},
  ): Promise<DiagnosisHealthView> {
    const requested = options.limit ?? DEFAULT_HEALTH_CASES_LIMIT;
    const limit = Math.min(Math.max(Math.trunc(requested), 1), 50);
    const [statusGroups, rows] = await Promise.all([
      this.prisma.diagnosisCase.groupBy({
        by: ['status'],
        where: { householdId },
        _count: { _all: true },
      }),
      this.prisma.diagnosisCase.findMany({
        where: { householdId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        include: {
          candidates: { orderBy: { rank: 'asc' } },
          feedback: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      }),
    ]);

    const cases: DiagnosisHealthCaseView[] = rows.map((row) => {
      const primary = row.candidates[0];
      const feedback = row.feedback[0];
      return {
        caseId: row.id,
        status: row.status,
        subjectDomain: row.subjectDomain,
        unitId: row.unitId,
        siteId: row.siteId,
        originConversationId: row.originConversationId,
        selectedCandidateId: row.selectedCandidateId,
        createdAt: row.createdAt,
        completedAt: row.completedAt,
        primaryCandidate: primary
          ? {
              candidateId: primary.id,
              profileId: primary.profileId,
              knowledgeVersion: primary.knowledgeVersion,
              label: primary.label,
              confidence: primary.confidence,
              severity: primary.severity,
              observedSymptoms: asStringArray(primary.observedSymptoms),
              adviceRefs: asStringArray(primary.adviceRefs),
              chemicalAllowed: primary.chemicalAllowed,
              rank: primary.rank,
            }
          : null,
        feedback: feedback
          ? {
              id: feedback.id,
              rating: feedback.rating,
              actualResult: feedback.actualResult,
              note: feedback.note,
              createdAt: feedback.createdAt,
            }
          : null,
      };
    });

    const statusCounts = Object.fromEntries(
      statusCountKeys.map((status) => [status, 0]),
    ) as Record<DiagnosisStatus, number>;
    // Counts cover every case, not only the page of recent ones shown below.
    let totalCases = 0;
    for (const group of statusGroups) {
      statusCounts[group.status] = group._count._all;
      totalCases += group._count._all;
    }

    const latest = cases[0] ?? null;
    const warnings: string[] = [];
    if (
      cases.some(
        (item) =>
          item.status === 'ANALYZING' ||
          item.status === 'DRAFT' ||
          item.status === 'QUALITY_CHECK',
      )
    ) {
      warnings.push('ANALYSIS_IN_PROGRESS');
    }
    if (latest?.status === 'NEEDS_RETAKE' && worthRetaking(rows[0]?.quality)) {
      warnings.push('RETAKE_REQUIRED');
    }
    if (cases.some((item) => item.status === 'FAILED')) {
      warnings.push('ANALYSIS_FAILED');
    }
    const riskLevel = computeRiskLevel(cases);
    if (riskLevel === 'HIGH') warnings.push('HIGH_SEVERITY_RISK');

    const summary: DiagnosisHealthSummaryView = {
      totalCases,
      recentCaseCount: cases.length,
      latestCaseId: latest?.caseId ?? null,
      latestStatus: latest?.status ?? null,
      latestAt: latest?.createdAt ?? null,
      statusCounts,
      riskLevel,
      warnings,
    };

    return { available: true, summary, cases };
  }
}

function computeRiskLevel(
  cases: DiagnosisHealthCaseView[],
): DiagnosisHealthRiskLevel {
  let level: DiagnosisHealthRiskLevel = 'NONE';
  // Cases come newest first: a unit's newer result replaces its older ones.
  // Cases without a unit may be different plants, so each of them still counts.
  const seenUnits = new Set<string>();
  for (const item of cases) {
    if (item.status !== 'COMPLETED' || !item.primaryCandidate) continue;
    if (item.unitId) {
      if (seenUnits.has(item.unitId)) continue;
      seenUnits.add(item.unitId);
    }
    const severity = item.primaryCandidate.severity?.toUpperCase();
    if (severity === 'HIGH' || severity === 'CRITICAL') return 'HIGH';
    if (severity === 'MEDIUM') {
      if (level === 'NONE' || level === 'LOW') level = 'MEDIUM';
    } else if (severity && level === 'NONE') {
      level = 'LOW';
    }
  }
  return level;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** A clear photo with no approved match gains nothing from a second shot. */
function worthRetaking(quality: unknown): boolean {
  const issue =
    typeof quality === 'object' && quality !== null && 'issue' in quality
      ? quality.issue
      : undefined;
  return issue !== 'NOT_SUBJECT' && issue !== 'OUT_OF_CATALOG';
}
