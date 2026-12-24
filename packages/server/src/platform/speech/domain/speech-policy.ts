import {
  badRequest,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import type { TtsOptions } from '../../ai-gateway/domain/ai.ports.js';

export const TTS_DEFAULT_SPEED = 1;
export const TTS_MIN_SPEED = 0.5;
export const TTS_MAX_SPEED = 2;
const VOICE_PATTERN = /^[\p{L}\p{N}_. -]{1,64}$/u;

export interface NormalizedTtsRequest {
  text: string;
  options: TtsOptions;
}

export function normalizeTtsRequest(
  input: { text: string; voice?: string; speed?: number },
  maxChars: number,
): NormalizedTtsRequest {
  const text = input.text.trim();
  if (!text) {
    throw badRequest(
      'SPEECH_TTS_TEXT_REQUIRED',
      'Nội dung cần đọc không được để trống.',
    );
  }
  if (text.length > maxChars) {
    throw badRequest(
      'SPEECH_TTS_TEXT_TOO_LONG',
      `Nội dung cần đọc vượt quá giới hạn ${maxChars} ký tự.`,
    );
  }

  const voice = input.voice?.trim();
  if (voice !== undefined && !VOICE_PATTERN.test(voice)) {
    throw badRequest('SPEECH_TTS_VOICE_INVALID', 'Giọng đọc không hợp lệ.');
  }

  const speed = input.speed;
  if (
    speed !== undefined &&
    (!Number.isFinite(speed) || speed < TTS_MIN_SPEED || speed > TTS_MAX_SPEED)
  ) {
    throw badRequest(
      'SPEECH_TTS_SPEED_INVALID',
      `Tốc độ đọc phải trong khoảng ${TTS_MIN_SPEED}–${TTS_MAX_SPEED}.`,
    );
  }

  return {
    text,
    options: {
      ...(voice ? { voice } : {}),
      ...(speed !== undefined ? { speed } : {}),
    },
  };
}

/** On NFD text: a letter or mark Vietnamese never writes (Hán, Hàn, Thái, ç, ü, ñ...). */
const FOREIGN_LETTER =
  /(?![a-zđªº])\p{L}|(?![\u0300-\u0303\u0306\u0309\u031b\u0323])\p{M}|n\u0303/iu;
const VIETNAMESE_MARK = /đ|[\u0300-\u0303\u0306\u0309\u031b\u0323]/iu;
/** Every Vietnamese word is one syllable: onset + rhyme, written here without marks. */
const VIETNAMESE_SYLLABLE = new RegExp(
  '^(?:ngh?|nh|ch|c(?![eiy])|gh|gi|kh|ph|qu|th|tr|[bdghklmnprstvx])?' +
    '(?:a[iouy]?|e[ou]?|i[au]?|o[aei]?|u[aeiouy]?|y|ieu|yeu|oa[iyo]|oeo|ua[yo]|uoi|uou|uya|uyu' +
    '|(?:a|e|i|o|u|y|ie|ye|oa|oe|oo|ua|ue|uo|uy|uye)(?:ch?|k|m|ng?|nh|p|t))$',
);
/** Loanwords and units farmers say in a Vietnamese sentence. */
const LOANWORDS = new Set(
  'ok okay kali ure vietgap globalgap trichoderma biogas kg g mg l ml m cm mm km ha'.split(
    ' ',
  ),
);

/**
 * DeepSeek ASR guesses the language and takes no language parameter, so it can
 * answer in English, Indonesian or French as well as in another script.
 * ponytail: spelling only; a foreign sentence made of Vietnamese-looking
 * syllables ("to me") still passes. An ASR with a language parameter fixes that.
 */
function isVietnamese(transcript: string): boolean {
  const text = transcript.normalize('NFD');
  if (FOREIGN_LETTER.test(text)) return false;
  const foreign = (text.match(/[\p{L}\p{M}]+/gu) ?? [])
    // NPK, DAP, pH: read as letters in every language.
    .filter((word) => !/^(?:[A-Z]{2,4}|pH)$/.test(word))
    .map((word) => normalizeText(word))
    .map((word) => !LOANWORDS.has(word) && !VIETNAMESE_SYLLABLE.test(word));
  const count = foreign.filter(Boolean).length;
  // Product and disease names are fine inside a sentence that is Vietnamese.
  return VIETNAMESE_MARK.test(text)
    ? count * 2 <= foreign.length &&
        !foreign.some((_, i) => foreign.slice(i, i + 3).filter(Boolean)[2])
    : count === 0;
}

export function assertVietnameseTranscript(transcript: string): void {
  if (!isVietnamese(transcript)) {
    throw unprocessable(
      'SPEECH_NOT_RECOGNIZED',
      'Mình chưa nghe rõ. Bạn thử nói lại hoặc gõ chữ giúp mình nhé.',
    );
  }
}

export function assertAudioPurpose(purpose: string): void {
  if (purpose !== 'CAPTURE_AUDIO') {
    throw badRequest(
      'SPEECH_AUDIO_PURPOSE_INVALID',
      'Media phải có purpose CAPTURE_AUDIO để xử lý giọng nói.',
    );
  }
}

export function ttsCacheKey(input: {
  householdId: string;
  providerScope: string;
  text: string;
  options: TtsOptions;
}): string {
  return JSON.stringify([
    input.householdId,
    input.providerScope,
    input.text,
    input.options.voice ?? 'alloy',
    input.options.speed ?? TTS_DEFAULT_SPEED,
  ]);
}
