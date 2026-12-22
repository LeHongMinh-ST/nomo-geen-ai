import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../shared/database/prisma.service.js';
import { PrismaDiagnosisHealthReader } from '../infrastructure/prisma-diagnosis-health.reader.js';

function caseRow(
  id: string,
  unitId: string | null,
  severity: string | null,
  status = 'COMPLETED',
) {
  return {
    id,
    status,
    unitId,
    createdAt: new Date('2026-12-22T00:00:00.000Z'),
    feedback: [],
    candidates: severity
      ? [{ id: `${id}-c`, severity, observedSymptoms: [], adviceRefs: [] }]
      : [],
  };
}

function readHealth(rows: unknown[], groups: Record<string, number>) {
  const prisma = {
    diagnosisCase: {
      findMany: async () => rows,
      groupBy: async () =>
        Object.entries(groups).map(([status, count]) => ({
          status,
          _count: { _all: count },
        })),
    },
  } as unknown as PrismaService;
  return new PrismaDiagnosisHealthReader(prisma).getHouseholdHealth('hh-1');
}

describe('PrismaDiagnosisHealthReader', () => {
  it('counts every case even when only recent ones are listed', async () => {
    const health = await readHealth([caseRow('a', null, 'LOW')], {
      COMPLETED: 8,
      NEEDS_RETAKE: 3,
    });
    expect(health.summary.totalCases).toBe(11);
    expect(health.summary.recentCaseCount).toBe(1);
    expect(health.summary.statusCounts).toMatchObject({
      COMPLETED: 8,
      NEEDS_RETAKE: 3,
      FAILED: 0,
    });
  });

  it('uses the newest result of a unit instead of an older severe one', async () => {
    const health = await readHealth(
      [
        caseRow('retake', 'unit-1', null, 'NEEDS_RETAKE'),
        caseRow('new', 'unit-1', 'LOW'),
        caseRow('old', 'unit-1', 'HIGH'),
      ],
      { COMPLETED: 2, NEEDS_RETAKE: 1 },
    );
    expect(health.summary.riskLevel).toBe('LOW');
  });

  it('keeps severe results of other units and of cases without a unit', async () => {
    const otherUnit = await readHealth(
      [caseRow('new', 'unit-1', 'LOW'), caseRow('old', 'unit-2', 'HIGH')],
      { COMPLETED: 2 },
    );
    expect(otherUnit.summary.riskLevel).toBe('HIGH');
    const noUnit = await readHealth(
      [caseRow('new', null, 'LOW'), caseRow('old', null, 'HIGH')],
      { COMPLETED: 2 },
    );
    expect(noUnit.summary.riskLevel).toBe('HIGH');
  });

  it('reads the photos of one conversation, using the result the user picked', async () => {
    const wheres: unknown[] = [];
    const candidates = [
      { id: 'c1', label: 'Bệnh đốm lá', confidence: 0.6, profileId: 'p1' },
      { id: 'c2', label: 'Bệnh thán thư', confidence: 0.5, profileId: 'p2' },
    ];
    const createdAt = new Date('2026-12-22T00:00:00.000Z');
    const reader = new PrismaDiagnosisHealthReader({
      diagnosisCase: {
        findMany: async ({ where }: { where: unknown }) => {
          wheres.push(where);
          return [
            { id: 'b', status: 'ANALYZING', createdAt, candidates: [] },
            {
              id: 'a',
              status: 'COMPLETED',
              createdAt,
              candidates,
              selectedCandidateId: 'c2',
              subjectRef: { cropRouting: { inferredSpeciesId: 'CROP_CHILI' } },
            },
          ];
        },
      },
    } as unknown as PrismaService);

    expect(await reader.listConversationCases('hh-1', 'conv-1')).toEqual([
      { caseId: 'b', createdAt },
      {
        caseId: 'a',
        createdAt,
        label: 'Bệnh thán thư',
        confidence: 0.5,
        profileId: 'p2',
        speciesId: 'CROP_CHILI',
      },
    ]);
    expect(wheres).toEqual([
      { householdId: 'hh-1', originConversationId: 'conv-1' },
    ]);
  });
});
