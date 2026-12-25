import type { PlannedTurn } from '../../capture/application/drafting/capture-planned-turn.js';
import { fieldOfSlot } from '../../capture/domain/draft-items.js';
import {
  isDeferCommand,
  isReviewCommand,
} from '../../capture/domain/household-planner.js';
import { ASSISTANT_POLICY_VERSION } from '../domain/assistant.types.js';
import { sameWords } from '../domain/assistant-tools.js';
import type { SessionContext } from '../domain/follow-up.js';
import { asRecord, type CoreAnswer } from './assistant-reply-support.js';

const PROFILE_REMINDER =
  'Bạn còn bản nháp hồ sơ chưa lưu — nói tiếp để mình hoàn tất nhé.';
const GENERIC_REMINDER =
  'Bạn còn bản nháp chưa lưu — nói tiếp để mình hoàn tất nhé.';

/** The draft of this conversation, whatever the last message was about. */
export interface OpenDraft {
  sessionId: string;
  draftVersion?: number;
  draftEntityTypes?: string[];
  draftFields?: string[];
  draftItems?: string[];
  pendingSlot?: string;
  options?: Array<{ value: string; label: string }>;
  /** What the draft still asks; absent while it only waits to be saved. */
  question?: string;
}

/** Said after an answer that left the draft alone. */
export function openDraftReminder(
  open: Pick<OpenDraft, 'draftEntityTypes' | 'question'>,
): string {
  if (open.question) return `Mình vẫn giữ bản nháp. ${open.question}`;
  return open.draftEntityTypes?.some(
    (type) => type === 'HOUSEHOLD_PROFILE' || type === 'FARM_PROFILE',
  )
    ? PROFILE_REMINDER
    : GENERIC_REMINDER;
}

/**
 * Whole-sentence replies that need no model: putting the question off, asking
 * for the card, or reading out one of the buttons.
 */
export function isQuickDraftReply(text: string, open: OpenDraft): boolean {
  return (
    (open.pendingSlot !== undefined && isDeferCommand(text)) ||
    isReviewCommand(text) ||
    pressedOption(text, open) !== undefined
  );
}

function pressedOption(text: string, open: OpenDraft) {
  const said = sameWords(text);
  return open.options?.find(({ label }) => sameWords(label) === said);
}

/** A button under "nói lại giúp mình" replaces a value the draft already has. */
export function pressToFix(
  text: string,
  open: OpenDraft,
): PlannedTurn | undefined {
  const option = pressedOption(text, open);
  const field = fieldOfSlot(open.pendingSlot);
  return option && field && open.draftVersion !== undefined
    ? {
        draftVersion: open.draftVersion,
        changes: [{ field, action: 'SET', said: option.label, option }],
        newItems: [],
      }
    : undefined;
}

/**
 * "Năm cân chứ" → "Bạn muốn sửa việc nào?" → "luống cải ngọt": the last reply
 * only means something together with what was said before the question.
 */
export function withAwaitedSentence(
  session: SessionContext,
  text: string,
): string {
  const parts = [text];
  for (let index = session.messages.length - 1; index > 0; index -= 2) {
    const asked = session.messages[index];
    const said = session.messages[index - 1];
    if (
      asked?.role !== 'ASSISTANT' ||
      asRecord(asked.metadata).awaitingItem !== true ||
      said?.role !== 'USER' ||
      !said.content?.trim()
    ) {
      break;
    }
    parts.unshift(said.content.trim().replace(/[.!?]+$/, ''));
  }
  return parts.join('. ');
}

/** Nothing was understood: the same question again, with its buttons. */
export function askDraftAgain(open: OpenDraft): CoreAnswer {
  return {
    kind: 'CLARIFY',
    policyVersion: ASSISTANT_POLICY_VERSION,
    captureSessionId: open.sessionId,
    ...(open.draftVersion !== undefined
      ? { draftVersion: open.draftVersion }
      : {}),
    clarification: {
      question: `Mình chưa rõ ý bạn. ${open.question ?? 'Bạn nói lại giúp mình nhé.'}`,
      options: open.options ?? [],
    },
  };
}

/** Joins a sentence before or after whatever the core says. */
export function withNote(
  core: CoreAnswer,
  note: string,
  where: 'BEFORE' | 'AFTER',
): CoreAnswer {
  const join = (text: string, gap: string) =>
    where === 'BEFORE' ? `${note}${gap}${text}` : `${text}${gap}${note}`;
  if (core.answer) {
    return {
      ...core,
      answer: { ...core.answer, text: join(core.answer.text, '\n\n') },
    };
  }
  if (core.clarification) {
    return {
      ...core,
      clarification: {
        ...core.clarification,
        question: join(core.clarification.question, ' '),
      },
    };
  }
  return core;
}
