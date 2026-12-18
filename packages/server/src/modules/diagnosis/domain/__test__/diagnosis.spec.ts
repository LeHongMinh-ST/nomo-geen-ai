import type { PestDiseaseProfile } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  assessImageQuality,
  confidenceLevel,
  DISCLAIMER_TEXT,
  decideDiagnosisOutcome,
  mapRawCandidates,
} from '../diagnosis.js';

const profile = {
  id: 'profile-1',
  version: 3,
  commonName: 'Sâu tơ',
  severity: 'MEDIUM',
  ipmSteps: [{ order: 1, kind: 'MANUAL', instruction: 'Bắt sâu' }],
} as unknown as PestDiseaseProfile;

describe('Diagnosis domain policies', () => {
  it('rejects tiny images for retake', () => {
    const quality = assessImageQuality([
      { mime: 'image/jpeg', sizeBytes: 1000 },
    ]);
    expect(quality.acceptable).toBe(false);
    expect(quality.flags).toContain('TOO_SMALL');
  });

  it('maps labels only to approved profiles', () => {
    const mapped = mapRawCandidates(
      [
        { label: 'Sâu tơ', confidence: 0.9 },
        { label: 'Không có trong KB', confidence: 0.99 },
      ],
      [profile],
    );
    expect(mapped).toHaveLength(1);
    expect(mapped[0]?.profile.id).toBe('profile-1');
  });

  it('returns retake outcome for low confidence', () => {
    expect(confidenceLevel(0.2)).toBe('LOW');
    const outcome = decideDiagnosisOutcome([
      { profile, confidence: 0.2, observedSymptoms: [] },
    ]);
    expect(outcome).toEqual({ status: 'NEEDS_RETAKE', candidates: [] });
  });

  it('uses linked knowledge version when present and keeps profile version fallback', () => {
    const linked = {
      ...profile,
      version: 2,
      knowledgeVersion: 5,
    } as unknown as PestDiseaseProfile;
    const linkedOutcome = decideDiagnosisOutcome([
      { profile: linked, confidence: 0.9, observedSymptoms: [] },
    ]);
    expect(linkedOutcome.candidates[0]?.knowledgeVersion).toBe(5);

    const unlinked = {
      ...profile,
      version: 2,
      knowledgeVersion: null,
    } as unknown as PestDiseaseProfile;
    const unlinkedOutcome = decideDiagnosisOutcome([
      { profile: unlinked, confidence: 0.9, observedSymptoms: [] },
    ]);
    expect(unlinkedOutcome.candidates[0]?.knowledgeVersion).toBe(2);
  });

  it('never allows chemicals when harvest window is unknown', () => {
    const outcome = decideDiagnosisOutcome(
      [{ profile, confidence: 0.9, observedSymptoms: ['lỗ trên lá'] }],
      { harvestWindowKnown: false },
    );
    expect(outcome.status).toBe('COMPLETED');
    expect(outcome.candidates[0]?.chemicalAllowed).toBe(false);
    expect(DISCLAIMER_TEXT).toContain('tham khảo');
  });
});
