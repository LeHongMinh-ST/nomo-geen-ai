import { redactPii } from '../../../shared/safety/redact.js';
import {
  hasQuestionCue,
  normalizeText,
} from '../../../shared/text/text.util.js';

/** One photo diagnosis made inside the conversation. */
export interface SessionDiagnosis {
  caseId: string;
  createdAt: Date;
  /** Absent while the photo is still being analysed or has no usable result. */
  label?: string;
  confidence?: number;
  speciesId?: string;
  profileId?: string;
}

/** What an assistant message was about; stored in its metadata. */
export interface FollowUpState {
  question: string;
  caseId?: string;
  /** Crop/animal the user named for the photo; empty when they do not know. */
  crop?: string;
  awaiting?: 'CROP' | 'TOPIC';
}

export interface SessionMessage {
  role: string;
  content: string;
  createdAt: Date;
  metadata?: unknown;
}

export interface SessionTurn {
  role: 'USER' | 'ASSISTANT';
  text: string;
}

export interface SessionContext {
  messages: SessionMessage[];
  /** Newest first. */
  diagnoses: SessionDiagnosis[];
}

export interface ResolvedFollowUp {
  question: string;
  caseId?: string;
  crop?: string;
  /** Nothing in the session says what the question is about. */
  missing?: 'TOPIC' | 'PHOTO_RESULT';
}

const MAX_TURNS = 6;
const MAX_TURN_CHARS = 300;
const MAX_REWRITE_CHARS = 300;

const DEICTIC =
  /(?<!\p{L})(bệnh|sâu|dịch|nấm|rệp|triệu chứng|tình trạng|hiện tượng|cái|con|loại)\s+(?:này|đó|đấy|ấy|kia|vừa rồi)(?!\p{L})/iu;
const DEICTIC_PLAIN =
  /\b(benh|sau|dich|nam|rep|trieu chung|tinh trang)\s+nay\b/i;
const PRONOUN = /(?<!\p{L})nó(?!\p{L})/iu;
const SUBJECTLESS = [
  /^(?:the |vay |con |roi |thi )*(?:cach )?(?:chua|tri|dieu tri|phong|phong tru|phong ngua|phong tranh|xu ly|khac phuc)(?: tri| benh)?(?: thi)? (?:nhu the nao|nhu nao|the nao|lam sao|ra sao|sao|kieu gi|bang cach nao|duoc khong)(?: vay| a| nhi| day| ha)*$/,
  /^(?:the |vay |roi )*(?:lam sao|lam the nao|lam gi)(?: de)? (?:chua|tri|dieu tri|phong|phong tru|phong ngua|xu ly|khac phuc)(?: benh| tri)?$/,
  /^(?:the |vay |roi )*(?:co )?(?:lay|lay lan|nguy hiem|nang)(?: lam)? (?:khong|nhu the nao|the nao)$/,
  /^(?:the |vay |roi )*(?:nguyen nhan(?: la gi| do dau| tu dau)?|vi sao(?: vay| bi vay)?|tai sao(?: vay| bi vay)?)$/,
];

function bare(text: string): string {
  return normalizeText(text)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The question cannot be understood without the earlier turns. */
export function dependsOnSession(text: string): boolean {
  const value = text.normalize('NFC');
  const plain = bare(text);
  return (
    DEICTIC.test(value) ||
    DEICTIC_PLAIN.test(value) ||
    PRONOUN.test(value) ||
    SUBJECTLESS.some((pattern) => pattern.test(plain))
  );
}

/** "Bệnh này chữa sao" + "Bệnh thán thư" → "Bệnh thán thư chữa sao". */
function nameTopic(text: string, name: string): string {
  const value = text.normalize('NFC');
  for (const pattern of [DEICTIC, DEICTIC_PLAIN]) {
    const match = pattern.exec(value);
    if (!match) continue;
    const noun = match[1] ?? '';
    const named = /^(?:benh|sau|dich|nam|rep)\b/.test(bare(name))
      ? name
      : `${noun} ${name}`;
    return value.replace(match[0], () => named);
  }
  if (PRONOUN.test(value)) return value.replace(PRONOUN, () => name);
  return `${name}: ${value}`;
}

/** True when the text names the diagnosed disease ("thán thư"). */
export function namesDiagnosis(text: string, label: string): boolean {
  const core = bare(label).replace(/^(?:benh|sau|dich)\s+/, '');
  return core.length > 0 && ` ${bare(text)} `.includes(` ${core} `);
}

function asState(metadata: unknown): FollowUpState | null {
  const state = (metadata as { followUp?: unknown } | null | undefined)
    ?.followUp as FollowUpState | undefined;
  return state && typeof state.question === 'string' ? state : null;
}

type Topic = { diagnosis: SessionDiagnosis } | { state: FollowUpState };

/** The latest photo or question the conversation was about. */
function latestTopic(session: SessionContext): Topic | null {
  const photo = session.diagnoses[0];
  for (let index = session.messages.length - 1; index >= 0; index -= 1) {
    const message = session.messages[index];
    if (message?.role !== 'ASSISTANT') continue;
    if (photo && photo.createdAt > message.createdAt) break;
    const state = asState(message.metadata);
    if (state && state.awaiting !== 'TOPIC') return { state };
    const intent = (message.metadata as { intent?: unknown } | null)?.intent;
    const asked = session.messages[index - 1];
    if (
      !state &&
      intent === 'ask_question' &&
      asked?.role === 'USER' &&
      !dependsOnSession(asked.content)
    ) {
      return { state: { question: asked.content } };
    }
  }
  return photo ? { diagnosis: photo } : null;
}

/**
 * Turns a question that leans on the conversation into a complete one.
 * `rewritten` is the model's version; without a usable one the topic is filled
 * in by rule. Returns null when the question already stands on its own.
 */
export function resolveFollowUp(
  session: SessionContext,
  text: string,
  rewritten?: string,
  selfContained = false,
): ResolvedFollowUp | null {
  const dependent = dependsOnSession(text);
  if (!dependent && selfContained) return null;
  const topic = latestTopic(session);
  if (dependent && topic && 'diagnosis' in topic && !topic.diagnosis.label) {
    return { question: text, missing: 'PHOTO_RESULT' };
  }

  const proposed = rewritten?.trim();
  let question: string | null = null;
  if (
    proposed &&
    proposed.length <= MAX_REWRITE_CHARS &&
    bare(proposed) !== bare(text) &&
    !dependsOnSession(proposed)
  ) {
    question = proposed;
  }

  const topicCaseId =
    topic &&
    ('diagnosis' in topic ? topic.diagnosis.caseId : topic.state.caseId);
  const topicPhoto = session.diagnoses.find(
    (item) => item.caseId === topicCaseId && item.label,
  );
  if (!question) {
    if (!dependent) return null;
    if (!topic) return { question: text, missing: 'TOPIC' };
    if (topicPhoto?.label) {
      question = nameTopic(text, topicPhoto.label);
    } else {
      const about = (topic as { state: FollowUpState }).state.question;
      return { question: `${text} (đang hỏi tiếp về: ${about})` };
    }
  }

  // Tie the question to a photo only when the photo supplied the disease name.
  const photo = [topicPhoto, ...session.diagnoses].find(
    (item) =>
      item?.label &&
      namesDiagnosis(question, item.label) &&
      !namesDiagnosis(text, item.label),
  );
  if (!photo) return { question };
  const crop = knownCrop(session, photo.caseId);
  return {
    question,
    caseId: photo.caseId,
    ...(crop !== undefined ? { crop } : {}),
  };
}

function knownCrop(
  session: SessionContext,
  caseId: string,
): string | undefined {
  for (const message of [...session.messages].reverse()) {
    const state = asState(message.metadata);
    if (state?.caseId === caseId && state.crop !== undefined) return state.crop;
  }
  return undefined;
}

const NOT_A_NAME =
  /^(?:cam on|khong|thoi|ok|oke|vang|da|uh?|duoc|chao|huy|bo qua)\b|\b(?:tuoi|bon|phun|thu hoach|ghi|luu|doi|hoan|huy|them|xoa|hom nay|hom qua|ngay mai)\b/;
const DOES_NOT_KNOW = /\b(?:khong biet|chua biet|khong ro|chua ro)\b/;

/** Reads a short reply to "Đây là cây gì?" or "Bạn hỏi bệnh gì?". */
export function resolvePendingReply(
  session: SessionContext,
  text: string,
): ResolvedFollowUp | null {
  const last = session.messages.at(-1);
  const state = last?.role === 'ASSISTANT' ? asState(last.metadata) : null;
  if (!state?.awaiting) return null;
  const photo = session.diagnoses[0];
  if (last && photo && photo.createdAt > last.createdAt) return null;
  const plain = bare(text);
  const base = {
    question: state.question,
    ...(state.caseId ? { caseId: state.caseId } : {}),
  };
  if (state.awaiting === 'CROP' && DOES_NOT_KNOW.test(plain)) {
    return { ...base, crop: '' };
  }
  const name = text
    .normalize('NFC')
    .replace(/[.,!?;:]+/g, ' ')
    .replace(
      /^\s*(?:(?:dạ|đây|nó|là|của|mình|tôi|em|trồng|nuôi|cây|con|lá)\s+)+/iu,
      '',
    )
    .replace(/(?:\s+(?:nhé|nha|ạ|đó|đấy|á))+\s*$/iu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const maxWords = state.awaiting === 'CROP' ? 5 : 12;
  if (
    !name ||
    name.split(' ').length > maxWords ||
    NOT_A_NAME.test(plain) ||
    hasQuestionCue(text) ||
    dependsOnSession(text)
  ) {
    return null;
  }
  return state.awaiting === 'CROP'
    ? { ...base, crop: name.charAt(0).toLowerCase() + name.slice(1) }
    : { question: nameTopic(state.question, name) };
}

function isHouseholdProfileRead(message: SessionMessage): boolean {
  const metadata = (message.metadata ?? null) as Record<string, unknown> | null;
  const response = metadata?.assistantResponse;
  if (!response || typeof response !== 'object') return false;
  const answer = (response as Record<string, unknown>).answer;
  if (!answer || typeof answer !== 'object') return false;
  const citations = (answer as Record<string, unknown>).citations;
  return (
    Array.isArray(citations) &&
    citations.some(
      (citation) =>
        typeof citation === 'object' &&
        citation !== null &&
        (citation as Record<string, unknown>).source === 'household_profile',
    )
  );
}

/** Recent turns, with photo results in place, for the model to read. */
export function sessionTurns(
  session: SessionContext,
  options: { redactNames?: string[] } = {},
): SessionTurn[] {
  const photos = session.diagnoses.map((item) => ({
    at: item.createdAt,
    role: 'ASSISTANT' as const,
    text: item.label
      ? `[Kết quả chẩn đoán ảnh: ${item.label}, độ tin cậy ${Math.round((item.confidence ?? 0) * 100)}%]`
      : '[Ảnh chẩn đoán chưa có kết quả]',
  }));
  const dropped = new Set<number>();
  session.messages.forEach((message, index) => {
    if (message.role !== 'ASSISTANT' || !isHouseholdProfileRead(message)) {
      return;
    }
    dropped.add(index);
    if (session.messages[index - 1]?.role === 'USER') dropped.add(index - 1);
  });
  const names = options.redactNames ?? [];
  const messages = session.messages
    .filter((_, index) => !dropped.has(index))
    .map((message) => ({
      at: message.createdAt,
      role:
        message.role === 'USER' ? ('USER' as const) : ('ASSISTANT' as const),
      text: redactPii(message.content, { names }).slice(0, MAX_TURN_CHARS),
    }));
  return [...messages, ...photos]
    .sort((left, right) => left.at.getTime() - right.at.getTime())
    .slice(-MAX_TURNS)
    .map(({ role, text }) => ({ role, text }));
}
