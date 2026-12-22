import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
} from '../../../shared/safety/safety-text.js';
import { detectEditIntent } from '../../../shared/text/edit-command.js';
import {
  type ExtractedProductionUnit,
  extractHouseholdSlots,
  extractLocationTexts,
  extractProductionUnits,
  extractProfileSlots,
} from '../../../shared/text/slot-extraction.js';
import {
  hasCompletedActionCue,
  hasQuestionCue,
  normalizeText,
} from '../../../shared/text/text.util.js';
import type {
  AiProvider,
  AsrResult,
  ExtractedIntent,
  IntentExtractionResult,
  LlmAnswer,
  LlmAnswerInput,
  SlotProvenance,
  TtsOptions,
  TtsResult,
  VisionAnalysisInput,
  VisionAnalysisResult,
} from '../domain/ai.ports.js';
import type { ProviderProfile } from '../domain/ai-routing.types.js';
import type { IntentMode } from '../domain/intent.js';

const INTENT_MODE_BY_INTENT: Record<string, IntentMode> = {
  safety_check: 'SAFETY_CHECK',
  ask_question: 'ASK',
  request_care_plan: 'PLAN',
  declare_farm_profile: 'PROFILE',
  update_farm_profile: 'PROFILE',
  onboarding_conversation: 'PROFILE',
  update_household_profile: 'PROFILE',
  create_crop_planting: 'LOG',
  log_care_event: 'LOG',
  record_input_application: 'LOG',
};

const CARE_EVENT_PATTERNS: Array<[RegExp, string]> = [
  [/\btuoi\b/, 'watering'],
  [/\b(lam co|nho co)\b/, 'weeding'],
  [/\btia\b/, 'pruning'],
  [/\bbat sau\b/, 'manual_pest_removal'],
  [/\b(quan sat|ghi chu)\b/, 'observation'],
];

const DEFER_PATTERN =
  /\b(de sau|nhac sau|luc khac|khong biet|chua biet|khong ro|chua ro)\b/;

function lastClauseBreak(prefix: string): number {
  let last = 0;
  for (const match of prefix.matchAll(/[,;.!?]|\b(?:nhung|ma)\b/g)) {
    last = (match.index ?? 0) + match[0].length;
  }
  return last;
}

/** True when `pattern` matches at least once without a negation cue before it. */
function hasPositiveMatch(normalized: string, pattern: RegExp): boolean {
  const flags = pattern.flags.includes('g')
    ? pattern.flags
    : `${pattern.flags}g`;
  const scan = new RegExp(pattern.source, flags);
  for (
    let match = scan.exec(normalized);
    match;
    match = scan.exec(normalized)
  ) {
    const prefix = normalized.slice(0, match.index);
    const segment = prefix
      .slice(lastClauseBreak(prefix))
      .replace(/\bkhong\s+chi\b/g, ' ');
    if (!/\b(?:khong|chua|chang)\b/.test(segment)) return true;
    if (match[0].length === 0) scan.lastIndex += 1;
  }
  return false;
}

interface SlotDraft {
  set(path: string, value: unknown, rawQuote?: string): void;
  finish(rawQuote?: string): ExtractedIntent;
}

function buildIntentDraft(
  intent: string,
  quote: string,
  confidence: number,
): SlotDraft {
  const trimmed = quote.trim();
  const slots: Record<string, unknown> = { rawText: trimmed };
  const slotProvenance: Record<string, SlotProvenance> = {
    rawText: { confidence, rawQuote: trimmed },
  };
  return {
    set(path, value, rawQuote) {
      if (value === undefined) return;
      slots[path] = value;
      slotProvenance[path] = {
        confidence,
        rawQuote: rawQuote?.trim() || trimmed,
      };
    },
    finish(rawQuote) {
      return {
        intent,
        slots,
        slotProvenance,
        confidence,
        rawQuote: rawQuote?.trim() || trimmed,
      };
    },
  };
}

function resolveIntentMode(items: ExtractedIntent[]): {
  mode: IntentMode;
  confidence: number;
} {
  const safety = items.find((item) => item.intent === 'safety_check');
  if (safety) return { mode: 'SAFETY_CHECK', confidence: safety.confidence };
  const action = items
    .filter((item) => {
      const mode = INTENT_MODE_BY_INTENT[item.intent];
      return mode !== undefined && mode !== 'ASK';
    })
    .sort((left, right) => right.confidence - left.confidence);
  const topAction = action[0];
  if (topAction) {
    return {
      mode: INTENT_MODE_BY_INTENT[topAction.intent] as IntentMode,
      confidence: topAction.confidence,
    };
  }
  const ask = items.find((item) => item.intent === 'ask_question');
  if (ask) return { mode: 'ASK', confidence: ask.confidence };
  const confidence = items.reduce(
    (max, item) => Math.max(max, item.confidence),
    0,
  );
  return { mode: 'UNCERTAIN', confidence: confidence || 0.3 };
}

function splitClauses(text: string): string[] {
  const clauses: string[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const decimalDot =
      char === '.' &&
      /\d/.test(text[index - 1] ?? '') &&
      /\d/.test(text[index + 1] ?? '');
    const separator =
      char === '\n' ||
      char === '!' ||
      char === '?' ||
      char === ';' ||
      (char === '.' && !decimalDot);
    if (!separator) continue;
    const clause = text.slice(start, index + 1).trim();
    if (clause) clauses.push(clause);
    start = index + 1;
  }
  const tail = text.slice(start).trim();
  if (tail) clauses.push(tail);
  if (detectEditIntent(text)) {
    // "Dời lịch tưới sang mai, hôm nay đã bón phân": two separate requests.
    return clauses.flatMap((clause) =>
      clause.split(
        /,\s*(?=(?:(?:hôm nay|hôm qua|sáng nay|chiều nay|tôi|em|mình|con)\s+)*(?:đã|vừa)\s)/iu,
      ),
    );
  }
  return clauses.length > 0 ? clauses : [text];
}

function correctedClause(clause: string, normalized: string): string {
  if (!/\bkhong phai\b/.test(normalized)) return clause;
  const match = /(?:mà|ma)\s+(?:là|la)\s+/i.exec(clause);
  return match ? clause.slice(match.index + match[0].length).trim() : clause;
}

function copyExtractedSlots(
  draft: SlotDraft,
  extracted: { slots: Record<string, unknown>; quotes: Record<string, string> },
): void {
  for (const [key, value] of Object.entries(extracted.slots)) {
    draft.set(key, value, extracted.quotes[key]);
  }
}

function extractClauseItems(clause: string, now: Date): ExtractedIntent[] {
  const items: ExtractedIntent[] = [];
  const normalized = normalizeText(clause);
  const questionCue = hasQuestionCue(clause);
  const completedCue = hasCompletedActionCue(clause);
  const asksAdvice = questionCue && !completedCue;

  const safetyCheck =
    isApplicationConsequenceQuestion(clause) ||
    /\b(kiem tra an toan|thoi gian cach ly)\b/.test(normalized);
  if (safetyCheck) {
    const draft = buildIntentDraft('safety_check', clause, 0.93);
    items.push(draft.finish());
  }

  const prescription = isPrescriptionRequest(clause);
  const applicationPattern =
    /\b(phun thuoc|thuoc tru|thuoc bao ve|tiem vac|vac xin|khang sinh|hoa chat|phun|bon phan|phan bon|bon lot|bon thuc|bon goc|bon la)\b/;
  const hasAccentedFertilizer = /\bbón\b/.test(clause.toLowerCase());
  const positiveAccentedFertilizer =
    hasAccentedFertilizer && hasPositiveMatch(normalized, /\bbon\b/);
  if (
    !safetyCheck &&
    !asksAdvice &&
    (hasPositiveMatch(normalized, applicationPattern) ||
      positiveAccentedFertilizer)
  ) {
    const draft = buildIntentDraft('record_input_application', clause, 0.88);
    if (prescription) draft.set('requestedDose', true);
    items.push(draft.finish());
  }

  const hasProfileAttribute =
    /\b(dien tich|nguon nuoc|muc dich|loai dat|chat dat|dat trong|mat do|so luong cay)\b/.test(
      normalized,
    ) ||
    /\bten\s+(?:ho so\s+)?vuon\b/.test(normalized) ||
    /\b(?:dia chi|vi tri|dia ban)\b/.test(normalized) ||
    /\b\d+(?:[.,]\d+)?\s*(?:m2|m²)(?![a-z0-9])/.test(normalized);
  const hasSelfUseCue = /\b(?:tu cung tu cap|gia dinh an)\b/.test(normalized);
  const hasGardenWord = /\b(?:vuon|khu vuon|manh vuon)\b/.test(normalized);
  const hasExplicitProfileAction =
    /\b(?:khai bao|cap nhat|sua|dieu chinh|doi|chuyen)\b/.test(normalized) &&
    hasGardenWord &&
    (hasProfileAttribute || hasSelfUseCue || /\bho so\b/.test(normalized));
  const hasOwnedGardenStatement =
    (/\b(?:toi|nha toi|minh|nha em|gia dinh toi)\s+(?:co|dang co|dang trong)\b/.test(
      normalized,
    ) &&
      hasGardenWord) ||
    /\b(?:vuon|khu vuon|manh vuon)\s+(?:nha\s+)?(?:toi|minh|em)\b/.test(
      normalized,
    );
  const profileTrigger =
    !questionCue &&
    (hasExplicitProfileAction ||
      (hasOwnedGardenStatement && (hasProfileAttribute || hasSelfUseCue)));
  if (profileTrigger) {
    const intent = /\b(cap nhat|sua|doi|chuyen|thay doi|dieu chinh)\b/.test(
      normalized,
    )
      ? 'update_farm_profile'
      : 'declare_farm_profile';
    const draft = buildIntentDraft(intent, clause, 0.87);
    copyExtractedSlots(draft, extractProfileSlots(clause));
    items.push(draft.finish());
  }

  const householdUpdateCue =
    /\b(sua thong tin ca nhan|cap nhat thong tin ca nhan|thong tin ca nhan|ho so ho|ho so gia dinh|cap nhat ho so|sua ho so|muc tieu|cac muc tieu|nhom can chu y|tre nho|tre em|con nho|nguoi cao tuoi|ong ba|mang thai|co bau|ban ra thi truong|tu cung tu cap|gia dinh an|sua ho ten|ten toi la|ten ho la)\b/.test(
      normalized,
    );
  const onboardingCue =
    /\b(khai bao san xuat|thiet lap ho so|bat dau san xuat|khai bao ho so ho|ho so san xuat|hom nay bat dau|muon bat dau trong|bat dau trong)\b/.test(
      normalized,
    );
  let onboarding = false;
  let householdTriggered = false;
  let onboardingUnits: ExtractedProductionUnit[] = [];
  if (
    !profileTrigger &&
    !questionCue &&
    (onboardingCue || householdUpdateCue)
  ) {
    householdTriggered = true;
    onboarding = onboardingCue;
    const intent = onboarding
      ? 'onboarding_conversation'
      : 'update_household_profile';
    const draft = buildIntentDraft(intent, clause, onboarding ? 0.93 : 0.9);
    const effectiveClause = correctedClause(clause, normalized);
    copyExtractedSlots(draft, extractHouseholdSlots(effectiveClause));
    copyExtractedSlots(draft, extractLocationTexts(effectiveClause));
    if (onboarding) {
      onboardingUnits = extractProductionUnits(effectiveClause, now);
      const firstUnit = onboardingUnits[0];
      if (firstUnit) {
        for (const [key, value] of Object.entries(firstUnit.slots)) {
          draft.set(key, value, firstUnit.quotes[key] ?? firstUnit.rawQuote);
        }
      }
    }
    items.push(draft.finish());
  }

  const planRequest =
    /\b(ke hoach|lich cham soc)\b/.test(normalized) ||
    (/\b(bat dau trong|muon trong|dinh trong)\b/.test(normalized) &&
      /\b(nen lam|lam the nao|the nao|sao)\b/.test(normalized));
  if (planRequest) {
    const draft = buildIntentDraft('request_care_plan', clause, 0.92);
    const profile = extractProfileSlots(clause);
    if (typeof profile.slots.areaM2 === 'number') {
      draft.set('areaM2', profile.slots.areaM2, profile.quotes.areaM2);
    }
    items.push(draft.finish());
  }

  if (!profileTrigger && !asksAdvice) {
    const units = onboarding
      ? onboardingUnits.slice(1)
      : extractProductionUnits(clause, now);
    for (const unit of units) {
      const draft = buildIntentDraft(
        'create_crop_planting',
        unit.rawQuote,
        0.89,
      );
      for (const [key, value] of Object.entries(unit.slots)) {
        draft.set(key, value, unit.quotes[key] ?? unit.rawQuote);
      }
      items.push(draft.finish());
    }
  }

  if (!profileTrigger && !onboarding && !householdTriggered && !asksAdvice) {
    for (const [pattern, eventType] of CARE_EVENT_PATTERNS) {
      if (!hasPositiveMatch(normalized, pattern)) continue;
      if (
        eventType === 'watering' &&
        /\b(?:cao|thang|ngay|nam)\s+tuoi\b/.test(normalized)
      ) {
        continue;
      }
      const draft = buildIntentDraft('log_care_event', clause, 0.85);
      draft.set('eventType', eventType);
      items.push(draft.finish());
    }
  }

  if (questionCue && !safetyCheck && !planRequest) {
    const draft = buildIntentDraft(
      'ask_question',
      clause,
      asksAdvice ? 0.92 : 0.82,
    );
    items.push(draft.finish());
  }

  return items;
}

@Injectable()
export class LocalAiProvider implements AiProvider {
  constructor(
    private readonly config: ConfigService,
    private readonly profile?: ProviderProfile,
  ) {}

  async generateAnswer(input: LlmAnswerInput): Promise<LlmAnswer> {
    const selected = input.knowledge.slice(0, 3);
    const top = selected[0];
    if (!top) {
      return {
        conclusion: '',
        steps: [],
        citedKnowledgeIds: [],
        modelVersion: this.modelVersion(),
        promptVersion: 'local.v1',
      };
    }
    const lines = top.excerpt
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => Boolean(line) && line !== top.summary)
      .slice(0, 3);
    return {
      conclusion: `Theo tri thức đã duyệt “${top.title}”: ${top.summary}`,
      steps: lines,
      citedKnowledgeIds: selected.map((item) => item.id),
      modelVersion: this.modelVersion(),
      promptVersion: 'local.v1',
    };
  }

  async extract(text: string): Promise<IntentExtractionResult> {
    const now = new Date();
    const items: ExtractedIntent[] = [];
    for (const clause of splitClauses(text)) {
      items.push(...extractClauseItems(clause, now));
    }
    if (items.length === 0) {
      const trimmed = text.trim();
      const draft = buildIntentDraft('uncertain', trimmed || text, 0.3);
      if (DEFER_PATTERN.test(normalizeText(text))) {
        draft.set('deferred', true);
      }
      items.push(draft.finish());
    }
    items.sort((left, right) => right.confidence - left.confidence);
    return {
      items,
      ...resolveIntentMode(items),
      modelVersion: this.modelVersion(),
      promptVersion: 'local-intent.v6',
    };
  }

  async analyze(input: VisionAnalysisInput): Promise<VisionAnalysisResult> {
    void input;
    return {
      candidates: [],
      modelVersion:
        this.profile?.visionModel ??
        this.profile?.model ??
        this.config.get<string>('AI_VISION_MODEL') ??
        'local-vision-v1',
      providerAvailable: false,
      needsRetake: false,
      promptVersion: 'local-vision.v1',
      provider: 'local',
      ...(this.profile?.id ? { providerId: this.profile.id } : {}),
    };
  }

  /**
   * Dev/local fallback ASR: no real speech model, returns a fixed Vietnamese
   * phrase so the capture pipeline stays testable end-to-end without keys.
   */
  async transcribe(audio: Buffer, mime: string): Promise<AsrResult> {
    void audio;
    void mime;
    return {
      transcript: LOCAL_ASR_TRANSCRIPT,
      confidence: 0.3,
      modelVersion: 'local-asr-v1',
      promptVersion: 'local-asr.v1',
      provider: 'local',
      ...(this.profile?.id ? { providerId: this.profile.id } : {}),
    };
  }

  /**
   * Dev/local fallback TTS: synthesizes a deterministic short WAV tone derived
   * from text/voice so media storage, signing and playback work without keys.
   */
  async synthesize(text: string, options?: TtsOptions): Promise<TtsResult> {
    return {
      audio: buildDeterministicWav(text, options),
      mime: 'audio/wav',
      modelVersion: 'local-tts-v1',
      promptVersion: 'local-tts.v1',
      provider: 'local',
      ...(this.profile?.id ? { providerId: this.profile.id } : {}),
    };
  }

  private modelVersion(): string {
    return (
      this.profile?.model ??
      this.config.get<string>('AI_MODEL') ??
      'local-extractive-v1'
    );
  }
}

const LOCAL_ASR_TRANSCRIPT = 'Hôm nay trồng 1 luống cải ngọt';
const LOCAL_TTS_SAMPLE_RATE = 8_000;

function buildDeterministicWav(text: string, options?: TtsOptions): Buffer {
  const speed = options?.speed && options.speed > 0 ? options.speed : 1;
  const baseSamples = Math.min(8_000, Math.max(400, text.length * 20));
  const sampleCount = Math.round(baseSamples / speed);
  const voiceSeed = [...(options?.voice ?? 'local')].reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );
  const frequency = 180 + (voiceSeed % 12) * 20;
  const data = Buffer.alloc(sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(
      Math.sin((2 * Math.PI * frequency * i) / LOCAL_TTS_SAMPLE_RATE) * 4_000,
    );
    data.writeInt16LE(sample, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(LOCAL_TTS_SAMPLE_RATE, 24);
  header.writeUInt32LE(LOCAL_TTS_SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
