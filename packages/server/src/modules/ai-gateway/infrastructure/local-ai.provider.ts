import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  HOUSEHOLD_GOAL_CODES,
  SENSITIVE_GROUP_CODES,
} from '../../../shared/household-profile.js';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
} from '../../../shared/safety/safety-text.js';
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
    const normalized = normalizeText(text);
    const items: ExtractedIntent[] = [];
    const questionCue = hasQuestionCue(text);
    const completedCue = hasCompletedActionCue(text);
    const asksAdvice = questionCue && !completedCue;
    const result = (): IntentExtractionResult => ({
      items,
      ...resolveIntentMode(items),
      modelVersion: this.modelVersion(),
      promptVersion: 'local-intent.v4',
    });

    const safetyCheck =
      isApplicationConsequenceQuestion(text) ||
      /\b(kiem tra an toan|thoi gian cach ly)\b/.test(normalized);
    if (safetyCheck) {
      items.push({
        intent: 'safety_check',
        slots: { rawText: text },
        confidence: 0.93,
        rawQuote: text,
      });
    }

    const prescription = isPrescriptionRequest(text);
    const applicationPattern =
      /\b(phun thuoc|thuoc tru|thuoc bao ve|bon phan|tiem vac|vac xin|khang sinh|hoa chat|phun|bon)\b/;
    if (!safetyCheck && !asksAdvice && applicationPattern.test(normalized)) {
      items.push({
        intent: 'record_input_application',
        slots: {
          rawText: text,
          ...(prescription ? { requestedDose: true } : {}),
        },
        confidence: 0.88,
        rawQuote: text,
      });
    }

    const hasProfileAttribute =
      /\b(dien tich|nguon nuoc|muc dich|loai dat|chat dat|dat trong|mat do|so luong cay)\b/.test(
        normalized,
      ) || /\b\d+(?:[.,]\d+)?\s*(?:m2|m²)(?![a-z0-9])/.test(normalized);
    const hasSelfUseCue = /\b(?:tu cung tu cap|gia dinh an)\b/.test(normalized);
    const isQuestionLike = questionCue;
    const hasGardenWord = /\b(?:vuon|khu vuon|manh vuon)\b/.test(normalized);
    const hasExplicitProfileAction =
      /\b(?:khai bao|cap nhat|sua|dieu chinh)\b/.test(normalized) &&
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
      !isQuestionLike &&
      (hasExplicitProfileAction ||
        (hasOwnedGardenStatement && (hasProfileAttribute || hasSelfUseCue)));
    if (profileTrigger) {
      const slots: Record<string, unknown> = { rawText: text };
      const area = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong|mét vuông)/i.exec(
        text,
      );
      if (area?.[1]) {
        slots.areaM2 = Number(area[1].replace(',', '.'));
      }
      const soil =
        /(đất thịt|dat thit|đất sét|dat set|đất cát|dat cat|đất phù sa|dat phu sa|đất bazan|dat bazan|đất mặn|dat man|đất phèn|dat phen)/i.exec(
          text,
        );
      if (soil?.[1]) slots.soilType = soil[1].toLowerCase();
      const water =
        /(giếng khoan|gieng khoan|nước ao|nuoc ao|nước mưa|nuoc mua|nước máy|nuoc may|kênh mương|kenh muong|sông suối|song suoi)/i.exec(
          text,
        );
      if (water?.[1]) slots.waterSource = water[1].toLowerCase();
      const purpose =
        /(trồng rau|trong rau|trồng ăn trái|trong an trai|trồng hoa|trong hoa|nuôi cá|nuoi ca|chăn nuôi|chan nuoi|tự cung tự cấp|tu cung tu cap)/i.exec(
          text,
        );
      if (purpose?.[1]) slots.purpose = purpose[1].toLowerCase();
      items.push({
        intent: /\b(cap nhat|sua|doi|thay doi|dieu chinh)\b/.test(normalized)
          ? 'update_farm_profile'
          : 'declare_farm_profile',
        slots,
        confidence: 0.87,
        rawQuote: text,
      });
    }

    const householdUpdateCue =
      /\b(sua thong tin ca nhan|cap nhat thong tin ca nhan|thong tin ca nhan|ho so ho|ho so gia dinh|cap nhat ho so|sua ho so|muc tieu|cac muc tieu|nhom can chu y|tre nho|tre em|con nho|nguoi cao tuoi|ong ba|mang thai|co bau|ban ra thi truong|tu cung tu cap|gia dinh an|sua ho ten|ten toi la|ten ho la)\b/.test(
        normalized,
      );
    const onboardingCue =
      /\b(khai bao san xuat|thiet lap ho so|bat dau san xuat|khai bao ho so ho|ho so san xuat|hom nay bat dau|muon bat dau trong|bat dau trong)\b/.test(
        normalized,
      );
    if (
      !profileTrigger &&
      !isQuestionLike &&
      (onboardingCue || householdUpdateCue)
    ) {
      const slots: Record<string, unknown> = { rawText: text };
      const goals: string[] = [];
      if (
        /(ban ra thi truong|ban ra cho|thuong mai|ban hang)/.test(normalized)
      ) {
        goals.push(HOUSEHOLD_GOAL_CODES.marketSale);
      }
      if (/(tu cung tu cap|gia dinh an|cho gia dinh|tu an)/.test(normalized)) {
        goals.push(HOUSEHOLD_GOAL_CODES.familyFood);
      }
      if (
        /(san xuat an toan|vietgap|huu co|an toan thuc pham)/.test(normalized)
      ) {
        goals.push(HOUSEHOLD_GOAL_CODES.safeProduce);
      }
      if (/(tiet kiem chi phi|giam chi phi)/.test(normalized)) {
        goals.push(HOUSEHOLD_GOAL_CODES.costSaving);
      }
      if (goals.length > 0) slots.goals = [...new Set(goals)];
      const groups: string[] = [];
      if (
        /(tre nho|tre em|con nho|co tre)/.test(normalized) &&
        !/(khong co tre|khong tre|chua co tre)/.test(normalized)
      ) {
        groups.push(SENSITIVE_GROUP_CODES.children);
      }
      if (
        /(nguoi cao tuoi|ong ba|co ong ba)/.test(normalized) &&
        !/(khong co nguoi cao tuoi|khong co ong ba|khong ong ba)/.test(
          normalized,
        )
      ) {
        groups.push(SENSITIVE_GROUP_CODES.elderly);
      }
      if (
        /(mang thai|co bau|phu nu mang thai)/.test(normalized) &&
        !/(khong mang thai|khong co bau|chua mang thai)/.test(normalized)
      ) {
        groups.push(SENSITIVE_GROUP_CODES.pregnant);
      }
      if (groups.length > 0) slots.sensitiveGroups = [...new Set(groups)];
      const nameMatch =
        /(?:sua\s+)?(?:ho\s+ten|ho\s+va\s+ten|ten\s+(?:toi|ho|nguoi dung|ca nhan)|ten)\s*(?:la|thanh|:|=)\s*([^,.;\n]+)/i.exec(
          text,
        );
      if (nameMatch?.[1]) {
        const candidate = nameMatch[1].trim();
        if (candidate && normalizeText(candidate).length >= 2) {
          slots.displayName = candidate;
        }
      }
      items.push({
        intent: onboardingCue
          ? 'onboarding_conversation'
          : 'update_household_profile',
        slots,
        confidence: onboardingCue ? 0.93 : 0.9,
        rawQuote: text,
      });
      return result();
    }

    const planRequest =
      /\b(ke hoach|lich cham soc)\b/.test(normalized) ||
      (/\b(bat dau trong|muon trong|dinh trong)\b/.test(normalized) &&
        /\b(nen lam|lam the nao|the nao|sao)\b/.test(normalized));
    if (planRequest) {
      const area = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong|mét vuông)/i.exec(
        text,
      );
      const slots: Record<string, unknown> = { rawText: text };
      if (area?.[1]) slots.areaM2 = Number(area[1].replace(',', '.'));
      items.push({
        intent: 'request_care_plan',
        slots,
        confidence: 0.92,
        rawQuote: text,
      });
    } else if (
      !profileTrigger &&
      !asksAdvice &&
      (/\btrong\b/.test(normalized) ||
        (/\b(?:nuoi|tha)\b/.test(normalized) &&
          /\b(?:ga|vit|lon|heo|bo|ca|tom)\b/.test(normalized)))
    ) {
      const animalCue =
        /\b(?:nuoi|tha)\b/.test(normalized) &&
        /\b(?:ga|vit|lon|heo|bo|ca|tom)\b/.test(normalized);
      const slots: Record<string, unknown> = { rawText: text };
      const area = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|met vuong|mét vuông)/i.exec(
        text,
      );
      if (area?.[1]) {
        slots.areaM2 = Number(area[1].replace(',', '.'));
      }
      const count =
        /\b(\d+)\s*(?:con|dan)\b/.exec(normalized) ??
        /\b(\d+)\s+(?:ga|vit|lon|heo|bo|ca|tom)\b/.exec(normalized);
      if (count?.[1]) {
        const parsed = Number(count[1]);
        if (Number.isInteger(parsed) && parsed > 0) slots.stockCount = parsed;
      }
      const isAqua = animalCue && /\b(?:ca|tom|ao)\b/.test(normalized);
      const isLivestock =
        animalCue && /\b(?:ga|vit|lon|heo|bo|chuong|dan)\b/.test(normalized);
      const siteType = /(nha mang|nhà màng)/i.test(text)
        ? 'NHA_MANG'
        : /(chuong|chuồng)/i.test(text) || isLivestock
          ? 'CHUONG'
          : /(ao|ao nuoc|ao nước)/i.test(text) || isAqua
            ? 'AO'
            : /(luong|luống)/i.test(text)
              ? 'LUONG'
              : /(chau|chậu)/i.test(text)
                ? 'CHAU'
                : /(gian|giàn)/i.test(text)
                  ? 'GIAN'
                  : /(ruong|ruộng)/i.test(text)
                    ? 'RUONG'
                    : undefined;
      if (siteType) slots.siteType = siteType;
      items.push({
        intent: 'create_crop_planting',
        slots,
        confidence: 0.9,
        rawQuote: text,
      });
    }

    const careRules: Array<[RegExp, string]> = [
      [/\btuoi\b/, 'watering'],
      [/\b(lam co|nho co)\b/, 'weeding'],
      [/\btia\b/, 'pruning'],
      [/\bbat sau\b/, 'manual_pest_removal'],
      [/\b(quan sat|ghi chu)\b/, 'observation'],
    ];
    if (!profileTrigger && !asksAdvice) {
      for (const [pattern, eventType] of careRules) {
        if (pattern.test(normalized)) {
          items.push({
            intent: 'log_care_event',
            slots: { eventType, rawText: text },
            confidence: 0.85,
            rawQuote: text,
          });
        }
      }
    }

    const hasLogItem = items.some(
      (item) => INTENT_MODE_BY_INTENT[item.intent] === 'LOG',
    );
    if (questionCue && hasLogItem) {
      items.push({
        intent: 'ask_question',
        slots: { rawText: text },
        confidence: 0.82,
        rawQuote: text,
      });
    }
    if (items.length === 0 && questionCue) {
      items.push({
        intent: 'ask_question',
        slots: { rawText: text },
        confidence: 0.82,
        rawQuote: text,
      });
    }
    if (items.length === 0) {
      items.push({
        intent: 'uncertain',
        slots: { rawText: text },
        confidence: 0.3,
        rawQuote: text,
      });
    }

    return result();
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
