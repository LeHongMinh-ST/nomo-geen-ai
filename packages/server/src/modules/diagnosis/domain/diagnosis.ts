import type {
  DiagnosisDomain,
  DiagnosisStatus,
  PestDiseaseProfile,
} from '@prisma/client';
import type {
  VisionObservation,
  VisionPhotoIssue,
} from '../../../platform/ai-gateway/domain/ai.ports.js';
import { badRequest } from '../../../shared/errors/domain-error.js';
import {
  recommendsChemicalUse,
  unsafeAiTextReason,
} from '../../../shared/safety/ai-output-safety.js';
import { chemicalUseSignals } from '../../../shared/safety/safety-text.js';
import { normalizeText } from '../../../shared/text/text.util.js';

export const DISCLAIMER_VERSION = 'mvp1.disclaimer.1';
export const DISCLAIMER_TEXT =
  'Kết quả từ AI mang tính tham khảo. Đọc kỹ nhãn thuốc trước khi dùng.';

export interface ConfidencePolicyConfig {
  version: string;
  high: number;
  medium: number;
}

export const DEFAULT_CONFIDENCE_POLICY: ConfidencePolicyConfig = {
  version: 'confidence.mvp1.1',
  high: 0.75,
  medium: 0.45,
};

export interface ImageQualityAssessment {
  score: number;
  acceptable: boolean;
  flags: string[];
  retakeGuidance?: string;
}

export function assessImageQuality(
  assets: Array<{ mime: string; sizeBytes: number }>,
): ImageQualityAssessment {
  const image = assets.find((asset) => asset.mime.startsWith('image/'));
  if (!image) {
    return {
      score: 0,
      acceptable: false,
      flags: ['NO_IMAGE'],
      retakeGuidance: 'Cần một ảnh rõ nét của cây hoặc con vật.',
    };
  }
  if (image.sizeBytes < 10_000) {
    return {
      score: 0.2,
      acceptable: false,
      flags: ['TOO_SMALL'],
      retakeGuidance:
        'Ảnh quá nhỏ hoặc mờ. Bạn chụp lại gần hơn, đủ sáng và giữ chắc tay.',
    };
  }
  return { score: 0.85, acceptable: true, flags: [] };
}

export interface UnmatchedPhotoNote {
  issue: VisionPhotoIssue;
  retakeGuidance?: string;
  observation?: VisionObservation;
}

export interface DiagnosisWebCitation {
  title: string;
  url: string;
}

export interface DiagnosisWebSuggestion {
  text: string;
  citations: DiagnosisWebCitation[];
}

const WEB_DOSE_PATTERN = /\b\d+(?:[.,]\d+)?\s*(?:ml|cc|g|gam|lít|lit|kg)\b/iu;
const WEB_SENTENCE_SPLIT = /(?<=[.!?])\s+|\n+/u;

export function sanitizeWebSuggestionText(value: string): string {
  const segments = value
    .split(WEB_SENTENCE_SPLIT)
    .map((sentence) => sentence.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .filter((sentence) => {
      if (sentence.includes('%') || WEB_DOSE_PATTERN.test(sentence)) {
        return false;
      }
      return (
        !chemicalUseSignals([sentence]).mentions &&
        !recommendsChemicalUse(sentence) &&
        !unsafeAiTextReason(sentence)
      );
    });
  return [...new Set(segments)].join(' ').slice(0, 900).trim();
}

export function buildDiagnosisWebSuggestion(input: {
  text: string;
  citations: Array<{ title: string; url: string }>;
}): DiagnosisWebSuggestion | null {
  const text = sanitizeWebSuggestionText(input.text);
  const byUrl = new Map<string, DiagnosisWebCitation>();
  for (const citation of input.citations) {
    const url = citation.url?.trim() ?? '';
    if (!/^https?:\/\//i.test(url) || byUrl.has(url)) continue;
    const title = citation.title?.trim().slice(0, 160) || url;
    byUrl.set(url, { title, url });
    if (byUrl.size >= 5) break;
  }
  const citations = [...byUrl.values()];
  if (!text || citations.length === 0) return null;
  return { text, citations };
}

const NOT_SUBJECT_GUIDANCE: Record<DiagnosisDomain | 'UNSURE', string> = {
  CROP: 'Trong ảnh không thấy cây trồng. Bạn chụp thẳng vào cây trồng cần xem nhé.',
  LIVESTOCK:
    'Trong ảnh không thấy vật nuôi. Bạn chụp thẳng vào con vật cần xem nhé.',
  AQUA: 'Trong ảnh không thấy thuỷ sản. Bạn chụp thẳng vào con cá, tôm cần xem nhé.',
  UNSURE:
    'Trong ảnh không thấy cây hay con vật. Bạn chụp thẳng vào cây hoặc con vật cần xem nhé.',
};
/** Keyed by what the photo shows: a chat photo is filed as a plant by default. */
const UNKNOWN_DISEASE_GUIDANCE = {
  CROP: 'Ảnh rõ rồi nhưng chưa đủ để biết cây bị bệnh gì. Bạn hỏi thêm cán bộ khuyến nông nhé.',
  LIVESTOCK:
    'Ảnh rõ rồi nhưng chưa đủ để biết con vật bị bệnh gì. Bạn hỏi thêm cán bộ thú y nhé.',
  AQUA: 'Ảnh rõ rồi nhưng chưa đủ để biết thủy sản bị bệnh gì. Bạn hỏi thêm cán bộ thủy sản hoặc thú y nhé.',
  UNSURE:
    'Ảnh rõ rồi nhưng chưa đủ để biết là bệnh gì. Bạn hỏi thêm cán bộ khuyến nông hoặc thú y nhé.',
};

/** Model text about a photo is unreviewed: an unsafe line becomes ''. */
function safePhotoLine(line: string, max: number): string {
  const trimmed = line.trim();
  return trimmed.length <= max &&
    !chemicalUseSignals([trimmed]).mentions &&
    !unsafeAiTextReason(trimmed)
    ? trimmed
    : '';
}

/** Says why no approved profile matched. */
export function unmatchedPhotoNote(
  vision: {
    photoIssue?: VisionPhotoIssue;
    observation?: VisionObservation;
  },
  subjectDomain?: DiagnosisDomain,
): UnmatchedPhotoNote | null {
  const issue = vision.photoIssue;
  if (!issue) return null;
  const retakeGuidance =
    issue === 'NOT_SUBJECT'
      ? (NOT_SUBJECT_GUIDANCE[subjectDomain ?? 'UNSURE'] ??
        NOT_SUBJECT_GUIDANCE.UNSURE)
      : issue === 'OUT_OF_CATALOG'
        ? UNKNOWN_DISEASE_GUIDANCE[vision.observation?.subject ?? 'UNSURE']
        : undefined;
  const seen =
    issue === 'OUT_OF_CATALOG'
      ? safePhotoLine(vision.observation?.seen ?? '', 400)
      : '';
  return {
    issue,
    ...(retakeGuidance ? { retakeGuidance } : {}),
    ...(seen
      ? {
          observation: {
            seen,
            possibleCauses: (vision.observation?.possibleCauses ?? [])
              .map((cause) => safePhotoLine(cause, 160))
              .filter(Boolean)
              .slice(0, 3),
          },
        }
      : {}),
  };
}

export function confidenceLevel(
  confidence: number,
  config: ConfidencePolicyConfig = DEFAULT_CONFIDENCE_POLICY,
): 'HIGH' | 'MEDIUM' | 'LOW' {
  if (confidence >= config.high) return 'HIGH';
  if (confidence >= config.medium) return 'MEDIUM';
  return 'LOW';
}

export interface MappedCandidate {
  profile: PestDiseaseProfile;
  confidence: number;
  observedSymptoms: string[];
}

export function mapRawCandidates(
  rawCandidates: Array<{
    label: string;
    confidence: number;
    observedSymptoms?: string[];
    profileId?: string;
  }>,
  profiles: PestDiseaseProfile[],
): MappedCandidate[] {
  const mapped: MappedCandidate[] = [];
  for (const raw of rawCandidates) {
    let profile = raw.profileId
      ? profiles.find((item) => item.id === raw.profileId)
      : undefined;
    if (!profile) {
      const label = normalizeText(raw.label);
      profile = profiles.find((item) => {
        const name = normalizeText(item.commonName);
        return name === label || name.includes(label) || label.includes(name);
      });
    }
    if (!profile) continue;
    mapped.push({
      profile,
      confidence: raw.confidence,
      observedSymptoms: (raw.observedSymptoms ?? [])
        .map((symptom) => safePhotoLine(symptom, 160))
        .filter(Boolean),
    });
  }
  return mapped.sort((a, b) => b.confidence - a.confidence);
}

export interface DisplayCandidate {
  profileId: string;
  knowledgeVersion: number;
  label: string;
  confidence: number;
  severity: string | null;
  observedSymptoms: string[];
  adviceRefs: string[];
  chemicalAllowed: boolean;
  rank: number;
}

export interface DiagnosisOutcome {
  status: Extract<DiagnosisStatus, 'COMPLETED' | 'NEEDS_RETAKE'>;
  candidates: DisplayCandidate[];
}

function hasCompleteChemicalStep(profile: PestDiseaseProfile): boolean {
  if (!Array.isArray(profile.ipmSteps)) return false;
  return profile.ipmSteps.some((step) => {
    if (typeof step !== 'object' || step === null) return false;
    if (!('kind' in step) || step.kind !== 'CHEMICAL') return false;
    if (!('safety' in step)) return false;
    const safety = step.safety;
    if (typeof safety !== 'object' || safety === null) return false;
    return (
      'dosage' in safety &&
      typeof safety.dosage === 'string' &&
      safety.dosage.trim().length > 0 &&
      'safeReentryHours' in safety &&
      typeof safety.safeReentryHours === 'number' &&
      'preHarvestDays' in safety &&
      typeof safety.preHarvestDays === 'number'
    );
  });
}

export function decideDiagnosisOutcome(
  mapped: MappedCandidate[],
  options: {
    confidencePolicy?: ConfidencePolicyConfig;
    harvestWindowKnown?: boolean;
  } = {},
): DiagnosisOutcome {
  const policy = options.confidencePolicy ?? DEFAULT_CONFIDENCE_POLICY;
  const top = mapped[0];
  if (!top) {
    return { status: 'NEEDS_RETAKE', candidates: [] };
  }
  const topLevel = confidenceLevel(top.confidence, policy);
  if (topLevel === 'LOW') {
    return { status: 'NEEDS_RETAKE', candidates: [] };
  }
  const ranked = mapped.slice(0, 3);
  const candidates: DisplayCandidate[] = ranked.map((candidate, index) => {
    const level = confidenceLevel(candidate.confidence, policy);
    const chemicalAllowed =
      level === 'HIGH' &&
      options.harvestWindowKnown === true &&
      hasCompleteChemicalStep(candidate.profile);
    return {
      profileId: candidate.profile.id,
      knowledgeVersion:
        candidate.profile.knowledgeVersion ?? candidate.profile.version,
      label: candidate.profile.commonName,
      confidence: candidate.confidence,
      severity: candidate.profile.severity ?? null,
      observedSymptoms: candidate.observedSymptoms,
      adviceRefs: [candidate.profile.id],
      chemicalAllowed,
      rank: index + 1,
    };
  });
  return { status: 'COMPLETED', candidates };
}

const DIAGNOSIS_TRANSITIONS: Record<DiagnosisStatus, DiagnosisStatus[]> = {
  DRAFT: ['QUALITY_CHECK', 'ANALYZING', 'NEEDS_RETAKE', 'FAILED'],
  QUALITY_CHECK: ['ANALYZING', 'NEEDS_RETAKE', 'FAILED'],
  ANALYZING: ['COMPLETED', 'NEEDS_RETAKE', 'FAILED'],
  COMPLETED: [],
  NEEDS_RETAKE: ['ANALYZING'],
  FAILED: ['ANALYZING'],
};

export function assertDiagnosisTransition(
  from: DiagnosisStatus,
  to: DiagnosisStatus,
): void {
  if (!DIAGNOSIS_TRANSITIONS[from].includes(to)) {
    throw badRequest(
      'INVALID_DIAGNOSIS_TRANSITION',
      `Không thể chuyển ca chẩn đoán từ ${from} sang ${to}.`,
    );
  }
}

export function declaredSpeciesIdOfSubjectRef(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const speciesId = (value as Record<string, unknown>).speciesId;
  return typeof speciesId === 'string' ? speciesId : null;
}

export function resolvedSpeciesIdOfSubjectRef(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const declared = declaredSpeciesIdOfSubjectRef(record);
  if (declared) return declared;
  if (
    typeof record.cropRouting === 'object' &&
    record.cropRouting !== null &&
    !Array.isArray(record.cropRouting)
  ) {
    const inferred = (record.cropRouting as Record<string, unknown>)
      .inferredSpeciesId;
    return typeof inferred === 'string' ? inferred : null;
  }
  return null;
}
