import type { AuthenticatedActor } from '../../../shared/auth/auth.types.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import type { CaptureService } from '../../capture/application/capture.service.js';
import { ASSISTANT_POLICY_VERSION } from '../domain/assistant.types.js';
import type { SessionContext } from '../domain/follow-up.js';
import type { DraftCommand } from '../domain/spoken-command.js';
import { asRecord, type CoreAnswer } from './assistant-reply-support.js';

export interface DraftOnScreen {
  kind: 'PROPOSAL' | 'CLARIFY';
  captureSessionId: string;
  draftVersion?: number;
  /** The assistant just asked what to change in this draft. */
  awaitingFix: boolean;
  /** The assistant just asked which piece of work was meant. */
  awaitingItem: boolean;
}

/** The draft the last assistant message was about; only that can be confirmed. */
export function draftOnScreen(session: SessionContext): DraftOnScreen | null {
  const last = session.messages.at(-1);
  if (last?.role !== 'ASSISTANT') return null;
  const metadata = asRecord(last.metadata);
  const { kind, captureSessionId, draftVersion } = asRecord(
    metadata.assistantResponse,
  );
  return (kind === 'PROPOSAL' || kind === 'CLARIFY') &&
    typeof captureSessionId === 'string'
    ? {
        kind,
        captureSessionId,
        ...(typeof draftVersion === 'number' ? { draftVersion } : {}),
        awaitingFix: metadata.awaitingFix === true,
        awaitingItem: metadata.awaitingItem === true,
      }
    : null;
}

/** Repeating a question must keep what it was waiting for. */
const PENDING_STATE = [
  'followUp',
  'gardenCheck',
  'useNow',
  'awaitingFix',
  'awaitingItem',
];

/** "Nói lại đi": the last reply again, with whatever it was asking for. */
export function lastReply(
  session: SessionContext,
): { core: CoreAnswer; state: Record<string, unknown> } | null {
  const last = session.messages.at(-1);
  if (last?.role !== 'ASSISTANT') return null;
  const metadata = asRecord(last.metadata);
  const { conversationId: _, ...core } = asRecord(metadata.assistantResponse);
  if (typeof core.kind !== 'string') return null;
  return {
    core: core as unknown as CoreAnswer,
    state: Object.fromEntries(
      PENDING_STATE.filter((key) => metadata[key] !== undefined).map((key) => [
        key,
        metadata[key],
      ]),
    ),
  };
}

const FIX_QUESTION =
  'Bạn muốn sửa chỗ nào? Bạn nói luôn giá trị đúng, ví dụ "ba mươi mét vuông" hoặc "hôm qua", hay nói "hủy" để bỏ bản nháp.';
const ALREADY_SAVED = 'Bản này đã lưu vào hồ sơ rồi, bạn không cần lưu lại.';
const DRAFT_SAVE_ERRORS: Record<string, string> = {
  CAPTURE_SESSION_NOT_FOUND:
    'Mình chưa tìm thấy bản nháp này. Bạn tải lại rồi thử lại nhé.',
  DRAFT_VERSION_CONFLICT:
    'Bản nháp đã thay đổi ở nơi khác. Bạn xem lại bản mới nhất rồi thử lại nhé.',
  IDEMPOTENCY_KEY_REUSED:
    'Mình chưa lưu được vì yêu cầu này đã được xử lý ở phiên khác. Bạn thử lại nhé.',
  SESSION_EXPIRED:
    'Bản nháp đã hết hạn nên mình chưa lưu được. Bạn tạo lại bản nháp nhé.',
  INVALID_CAPTURE_STATE:
    'Bản nháp không còn ở trạng thái chờ lưu nên mình chưa lưu được. Bạn tải lại nhé.',
  CARE_TASK_NOT_COMPLETABLE:
    'Việc chăm sóc đã thay đổi nên mình chưa lưu được. Bạn tải lại rồi thử lại nhé.',
  CARE_TASK_UNIT_MISMATCH:
    'Việc chăm sóc không còn khớp với nơi trồng, nuôi đã chọn nên mình chưa lưu được.',
  SAFETY_DATA_REQUIRED:
    'Mình chưa lưu được vì thiếu thông tin an toàn bắt buộc. Bạn bổ sung tên sản phẩm, ngày dùng rồi thử lại nhé.',
};

export function systemAnswer(
  text: string,
  citations: unknown[] = [],
): CoreAnswer {
  return {
    kind: 'ANSWER',
    policyVersion: ASSISTANT_POLICY_VERSION,
    answer: { text, citations, answerKind: 'GROUNDED' },
  };
}

export function askWhatToFix(
  captureSessionId: string,
  draftVersion?: number,
): CoreAnswer {
  return {
    kind: 'CLARIFY',
    policyVersion: ASSISTANT_POLICY_VERSION,
    captureSessionId,
    draftVersion,
    clarification: { question: FIX_QUESTION, options: [] },
  };
}

/**
 * "Không phải" that changed nothing: showing the same card again would sound
 * like the correction was taken.
 */
export function nothingFixed(
  core: CoreAnswer,
  open: { sessionId: string; draftVersion?: number },
  wasFix: boolean,
): boolean {
  return (
    wasFix &&
    core.kind === 'PROPOSAL' &&
    core.captureSessionId === open.sessionId &&
    core.draftVersion === open.draftVersion
  );
}

/** Saves, drops or reopens the draft the user has just been shown. */
export async function runDraftCommand(
  capture: CaptureService,
  actor: AuthenticatedActor,
  draft: DraftOnScreen,
  command: DraftCommand,
): Promise<CoreAnswer> {
  const { captureSessionId } = draft;
  const settled = (text: string): CoreAnswer => ({
    ...systemAnswer(text),
    captureSessionId,
  });
  try {
    let session: Pick<
      Awaited<ReturnType<CaptureService['getSession']>>,
      'state' | 'draftVersion' | 'assistantQuestion'
    > = await capture.getSession(actor, captureSessionId);
    if (session.state === 'DONE') return settled(ALREADY_SAVED);
    if (session.state === 'DISCARDED') {
      return settled('Bản nháp này đã bị hủy nên mình chưa lưu gì.');
    }
    if (command === 'CANCEL') {
      await capture.cancel(actor, captureSessionId);
      return settled('Mình đã hủy bản nháp, chưa lưu gì vào hồ sơ.');
    }
    if (command === 'REJECT') {
      return askWhatToFix(captureSessionId, session.draftVersion);
    }
    if (draft.awaitingFix) {
      // "Ừ" answers "sửa chỗ nào?", not the card: show it and ask once more.
      if (session.state === 'CLARIFYING') {
        session = await capture.submitTurn(
          actor,
          captureSessionId,
          { text: 'xem lại bản nháp' },
          {
            skipUserTurn: true,
            planned: {
              draftVersion: session.draftVersion,
              changes: [],
              newItems: [],
            },
          },
        );
      }
      if (session.state !== 'CONFIRMING') {
        return askWhatToFix(captureSessionId, session.draftVersion);
      }
      return {
        kind: 'PROPOSAL',
        policyVersion: ASSISTANT_POLICY_VERSION,
        captureSessionId,
        draftVersion: session.draftVersion,
        answer: {
          text: `Mình chưa sửa gì và chưa lưu. ${session.assistantQuestion ?? 'Bạn xem lại bản nháp rồi xác nhận lưu nhé.'}`,
          citations: [],
          answerKind: 'ESCALATE',
        },
      };
    }
    const { planSuggestions } = await capture.confirm(actor, captureSessionId, {
      draftVersion: session.draftVersion,
      // Saying yes twice must not save twice.
      idempotencyKey: `voice:${captureSessionId}:${session.draftVersion}`,
    });
    const [plan] = planSuggestions;
    return settled(
      plan
        ? `Đã lưu vào hồ sơ. Nếu muốn có lịch chăm sóc, bạn nói "Tạo lịch chăm sóc cho ${plan.speciesLabel} ở ${plan.siteName}".`
        : 'Đã lưu vào hồ sơ.',
    );
  } catch (error) {
    // A refusal (safety rule, changed draft) must be heard, never sound saved.
    if (!(error instanceof DomainError)) throw error;
    return draftRefusal(error);
  }
}

/** Why the draft could not be saved or changed, in words to be heard. */
export function draftRefusal(error: DomainError): CoreAnswer {
  const saved =
    error.code === 'INVALID_CAPTURE_STATE' &&
    asRecord(error.details).state === 'DONE';
  return {
    kind: 'BLOCKED',
    blockedReason: error.code,
    policyVersion: ASSISTANT_POLICY_VERSION,
    answer: {
      text: saved
        ? ALREADY_SAVED
        : (DRAFT_SAVE_ERRORS[error.code] ?? `Chưa lưu được. ${error.message}`),
      citations: [],
      answerKind: 'REFUSED',
    },
  };
}
