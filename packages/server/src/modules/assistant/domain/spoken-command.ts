import { hasQuestionCue } from '../../../shared/text/text.util.js';

/**
 * Whole-sentence replies understood without the model. Every pattern must
 * cover the full sentence, so "đồng ý nhưng sửa ngày" is never a plain yes.
 *
 * Words keep their accents: "đúng", "đừng" and "dùng" all read "dung" without
 * them, and mistaking one for another would save what the user refused.
 */
export type DraftCommand = 'CONFIRM' | 'CANCEL' | 'REJECT';
export type SmallTalk = 'GREETING' | 'THANKS' | 'HELP' | 'REPEAT';

const POLITE =
  'dạ|ạ|à|ơi|nhé|nha|nhá|nào|đi|rồi|thế|vậy|này|luôn|giúp|giùm|hộ|cho|tôi|mình|em|bạn|trợ lý|ai';
const DRAFT = 'bản nháp|bản này|việc này|cái này|cái đó|nó|vào hồ sơ|hồ sơ';

function whole(core: string, extra = ''): RegExp {
  const filler = `${POLITE}${extra ? `|${extra}` : ''}`;
  return new RegExp(
    `^(?:(?:${filler}) )*(?:${core})(?: (?:${filler}|${core}))*$`,
    'u',
  );
}

const CONFIRM = whole(
  'ừ|ừm|ờ|vâng|ok|oke|okê|okay|được|đúng|chuẩn|chính xác|đồng ý|xác nhận|chốt|lưu|lưu lại|ghi lại|luu|luu di|luu lai|dong y|xac nhan',
  DRAFT,
);
const CANCEL = whole(
  'hủy|huỷ|hủy bỏ|huỷ bỏ|bỏ|xóa|xoá|dừng lại|không lưu|đừng lưu|không ghi|đừng ghi|không muốn|không cần|khỏi|khỏi lưu|huy|huy bo|khong luu',
  `${DRAFT}|thôi|không|nữa|lưu`,
);
const NEVER_MIND = whole('thôi', 'không|nữa');
const REJECT = whole(
  'không|không phải|không đúng|chưa đúng|chưa|sai|nhầm|sửa|sửa lại|muốn sửa|khong phai|sua lai',
  DRAFT,
);

const GREETING = whole(
  'xin chào|chào|chào buổi sáng|hello|hi|alo|a lô|xin chao',
  'nomo|nomogreen|nomo green',
);
const THANKS = whole(
  'cảm ơn|cám ơn|tạm biệt|cam on',
  'ừ|vâng|ok|được|nhiều|lắm|xin|rất|chào',
);
const HELP =
  /^(?:(?:bạn|em|trợ lý|ai|ứng dụng|mày) )?(?:có thể |biết )?(?:giúp|làm|hỗ trợ)(?: (?:tôi|mình|em))?(?: được)?(?: (?:những|việc))?(?: gì| gì cho (?:tôi|mình)| việc gì)(?: (?:vậy|thế|nhỉ|ạ|nào))*$|^(?:hướng dẫn|chỉ)(?: (?:tôi|mình))? (?:cách )?(?:dùng|sử dụng)(?: (?:ứng dụng|trợ lý|app))?$/u;
const REPEAT = whole(
  '(?:nói|đọc|nhắc|lặp) lại|noi lai|doc lai',
  'hãy|làm ơn|câu vừa rồi|câu trả lời|câu đó|lần nữa|một lần nữa|được không|xem',
);

function spoken(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** A reply to the draft on screen, or null when it says something else. */
export function draftCommand(
  text: string,
  shown: 'PROPOSAL' | 'CLARIFY',
): DraftCommand | null {
  if (text.includes('?')) return null;
  const said = spoken(text);
  if (CANCEL.test(said)) return 'CANCEL';
  if (shown === 'CLARIFY') return null;
  if (NEVER_MIND.test(said)) return 'CANCEL';
  if (REJECT.test(said)) return 'REJECT';
  return CONFIRM.test(said) && !hasQuestionCue(text) ? 'CONFIRM' : null;
}

export function smallTalk(text: string): SmallTalk | null {
  const said = spoken(text);
  if (REPEAT.test(said)) return 'REPEAT';
  if (HELP.test(said)) return 'HELP';
  if (THANKS.test(said)) return 'THANKS';
  return GREETING.test(said) ? 'GREETING' : null;
}
