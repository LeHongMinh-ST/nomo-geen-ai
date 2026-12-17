import { conflict } from '../../../shared/errors/domain-error.js';

export const CAPTURE_STATES = [
  'COLLECTING',
  'CLARIFYING',
  'CONFIRMING',
  'COMMITTING',
  'DONE',
  'FAILED',
  'DISCARDED',
] as const;

export type CaptureStateValue = (typeof CAPTURE_STATES)[number];

const TRANSITIONS: Record<CaptureStateValue, CaptureStateValue[]> = {
  COLLECTING: ['CLARIFYING', 'CONFIRMING', 'DISCARDED'],
  CLARIFYING: ['COLLECTING', 'CLARIFYING', 'CONFIRMING', 'DISCARDED'],
  CONFIRMING: ['CLARIFYING', 'CONFIRMING', 'COMMITTING', 'DISCARDED'],
  COMMITTING: ['DONE', 'CLARIFYING', 'FAILED'],
  FAILED: ['CONFIRMING', 'DISCARDED'],
  DONE: [],
  DISCARDED: [],
};

export function canTransition(
  from: CaptureStateValue,
  to: CaptureStateValue,
): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(
  from: CaptureStateValue,
  to: CaptureStateValue,
): void {
  if (!canTransition(from, to)) {
    throw conflict(
      'INVALID_CAPTURE_TRANSITION',
      `Không thể chuyển phiên nhập liệu từ ${from} sang ${to}.`,
    );
  }
}

export function isTerminalState(state: CaptureStateValue): boolean {
  return state === 'DONE' || state === 'DISCARDED';
}
