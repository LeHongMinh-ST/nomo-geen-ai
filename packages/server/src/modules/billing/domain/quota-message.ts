import type { UsageKind } from '@prisma/client';
import { displayDate } from '../../../shared/text/display-date.js';
import type { QuotaState } from './quota.types.js';

/** User-facing sentence when a quota kind is exhausted. */
export function quotaExceededText(
  kind: UsageKind,
  state: QuotaState,
  planCode: string,
): string {
  if (planCode === 'FREE') {
    return kind === 'QUESTION'
      ? 'Bạn đã dùng hết lượt hỏi miễn phí. Chọn gói để hỏi tiếp nhé.'
      : 'Bạn đã dùng hết lượt quét miễn phí. Chọn gói để quét tiếp nhé.';
  }
  const used =
    kind === 'QUESTION'
      ? `${state.limit ?? 0} câu hỏi`
      : `${state.limit ?? 0} lượt quét`;
  const base = `Bạn đã dùng hết ${used} của kỳ này.`;
  return state.resetsOn
    ? `${base} Lượt mới có từ ngày ${displayDate(state.resetsOn)}.`
    : base;
}
