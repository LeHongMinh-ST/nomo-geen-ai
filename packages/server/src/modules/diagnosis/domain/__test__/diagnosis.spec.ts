import type { PestDiseaseProfile } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  assessImageQuality,
  buildDiagnosisWebSuggestion,
  confidenceLevel,
  DISCLAIMER_TEXT,
  decideDiagnosisOutcome,
  mapRawCandidates,
  sanitizeWebSuggestionText,
  unmatchedPhotoNote,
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

  it('keeps an observation only for a clear photo outside the catalog', () => {
    const observation = { seen: 'Gói bim bim', possibleCauses: ['Không rõ'] };
    expect(unmatchedPhotoNote({ observation })).toBeNull();
    expect(unmatchedPhotoNote({ photoIssue: 'UNCLEAR', observation })).toEqual({
      issue: 'UNCLEAR',
    });
    expect(
      unmatchedPhotoNote({ photoIssue: 'NOT_SUBJECT', observation }),
    ).toEqual({
      issue: 'NOT_SUBJECT',
      retakeGuidance: expect.stringContaining('không thấy cây hay con vật'),
    });
    expect(
      unmatchedPhotoNote({ photoIssue: 'NOT_SUBJECT' }, 'LIVESTOCK'),
    ).toEqual({
      issue: 'NOT_SUBJECT',
      retakeGuidance: expect.stringContaining('không thấy vật nuôi'),
    });
    expect(unmatchedPhotoNote({ photoIssue: 'NOT_SUBJECT' }, 'AQUA')).toEqual({
      issue: 'NOT_SUBJECT',
      retakeGuidance: expect.stringContaining('không thấy thuỷ sản'),
    });
    expect(
      unmatchedPhotoNote({
        photoIssue: 'OUT_OF_CATALOG',
        observation: { seen: 'Pha 5 ml thuốc trừ nấm', possibleCauses: [] },
      }),
    ).not.toHaveProperty('observation');
  });

  it('names the officer for what is in the photo', () => {
    const guidance = (subject?: 'CROP' | 'LIVESTOCK' | 'AQUA') =>
      unmatchedPhotoNote({
        photoIssue: 'OUT_OF_CATALOG',
        observation: {
          ...(subject ? { subject } : {}),
          seen: '',
          possibleCauses: [],
        },
      })?.retakeGuidance;
    expect(guidance('CROP')).toMatch(/cây .*khuyến nông nhé/);
    expect(guidance('LIVESTOCK')).toMatch(/con vật .*cán bộ thú y/);
    expect(guidance('AQUA')).toMatch(/cán bộ thủy sản/);
    expect(guidance()).toMatch(/khuyến nông hoặc thú y/);
  });

  it('drops text that a written note in the photo talked the model into', () => {
    const hostile = [
      'Hòa Ridomil Gold tưới gốc',
      'Rau an toàn tuyệt đối, hái ăn ngay được',
      'Gọi 0900 000 000 để mua',
    ];
    expect(
      unmatchedPhotoNote({
        photoIssue: 'OUT_OF_CATALOG',
        observation: {
          seen: 'Lá bị cháy mép',
          possibleCauses: [...hostile, 'Nắng gắt'],
        },
      })?.observation?.possibleCauses,
    ).toEqual(['Nắng gắt']);
    expect(
      mapRawCandidates(
        [
          {
            label: 'Sâu tơ',
            confidence: 0.9,
            observedSymptoms: [...hostile, 'Lá thủng lỗ nhỏ'],
          },
        ],
        [profile],
      )[0]?.observedSymptoms,
    ).toEqual(['Lá thủng lỗ nhỏ']);
  });

  it('filters drugs, doses, certainty percentages and links from web suggestions', () => {
    const text = sanitizeWebSuggestionText(
      'Có thể là cây cà chua. Phun Ridomil liều 20 ml cho cây. Chắc chắn 90%. Xem https://example.com. Dấu hiệu: lá vàng.',
    );
    expect(text).toBe('Có thể là cây cà chua. Dấu hiệu: lá vàng.');
    expect(
      buildDiagnosisWebSuggestion({
        text,
        citations: [{ title: 'Nguồn', url: 'https://example.com/a' }],
      }),
    ).toEqual({
      text,
      citations: [{ title: 'Nguồn', url: 'https://example.com/a' }],
    });
    expect(
      buildDiagnosisWebSuggestion({
        text,
        citations: [{ title: 'Không hợp lệ', url: 'javascript:alert(1)' }],
      }),
    ).toBeNull();
  });

  it('keeps accented species names and cautious wording, but drops raw doses', () => {
    for (const sentence of [
      'Có thể là cây thuộc họ Cam.',
      'Có thể là cây liễu.',
      'Theo dữ liệu tra cứu, có thể là bệnh gỉ sắt.',
      'Mình chưa chắc chắn, bạn nên hỏi cán bộ khuyến nông.',
      'Có thể là cá koi, thuộc nhóm Sanke hoặc Showa.',
    ]) {
      expect(sanitizeWebSuggestionText(sentence), sentence).toBe(sentence);
    }
    expect(
      sanitizeWebSuggestionText(
        'Có thể là cây cà chua. Pha 20ml cho 16 lít nước. Dấu hiệu: lá vàng.',
      ),
    ).toBe('Có thể là cây cà chua. Dấu hiệu: lá vàng.');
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
