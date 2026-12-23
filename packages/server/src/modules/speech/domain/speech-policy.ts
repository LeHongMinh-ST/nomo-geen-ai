import {
  badRequest,
  unprocessable,
} from '../../../shared/errors/domain-error.js';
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

/** Chữ cái ngoài hệ Latin (Hán, Hàn, Thái, Kirin...): tiếng Việt không bao giờ dùng. */
const NON_LATIN_LETTER =
  /(?![\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])\p{L}/u;

/**
 * ASR tự đoán ngôn ngữ và không cho ép tiếng Việt, nên đôi khi trả chữ nước khác.
 * ponytail: không bắt được khi đoán nhầm sang tiếng dùng chữ Latin (Anh, Indonesia);
 * cần ASR có tham số ngôn ngữ nếu gặp nhiều.
 */
export function assertVietnameseTranscript(transcript: string): void {
  if (NON_LATIN_LETTER.test(transcript)) {
    throw unprocessable(
      'SPEECH_NOT_RECOGNIZED',
      'Em chưa nghe rõ. Bạn thử nói lại hoặc gõ chữ giúp em.',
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
