import { describe, expect, it } from 'vitest';
import { draftCommand, smallTalk } from '../spoken-command.js';

describe('draftCommand', () => {
  it.each([
    'Đồng ý, lưu đi.',
    'Đúng rồi',
    'Ừ, lưu.',
    'Dạ vâng ạ',
    'Đúng, lưu',
    'OK',
    'Lưu vào hồ sơ giúp tôi nhé',
    'Được rồi, lưu lại đi',
  ])('lưu: %s', (text) => {
    expect(draftCommand(text, 'PROPOSAL')).toBe('CONFIRM');
    expect(draftCommand(text, 'CLARIFY')).toBeNull();
  });

  it.each([
    'Thôi hủy đi',
    'Đừng lưu',
    'Không lưu nữa',
    'Huỷ bỏ bản nháp này đi',
    'Bỏ đi',
    'Không cần nữa',
  ])('hủy: %s', (text) => {
    expect(draftCommand(text, 'PROPOSAL')).toBe('CANCEL');
    expect(draftCommand(text, 'CLARIFY')).toBe('CANCEL');
  });

  it('"thôi" chỉ hủy khi thẻ đang chờ lưu, giữa câu hỏi thì là để sau', () => {
    expect(draftCommand('Thôi', 'PROPOSAL')).toBe('CANCEL');
    expect(draftCommand('Thôi', 'CLARIFY')).toBeNull();
  });

  it.each(['Không phải', 'Chưa đúng', 'Sai rồi', 'Không', 'Sửa lại đi'])(
    'hỏi chỗ cần sửa: %s',
    (text) => expect(draftCommand(text, 'PROPOSAL')).toBe('REJECT'),
  );

  it.each([
    'Đồng ý nhưng sửa ngày thành hôm qua',
    'Không phải, ba mươi mét vuông',
    'Lưu ý gì khi bón phân',
    'Đúng không?',
    'Được chưa?',
    'Dùng',
    'Lựu',
    'Đừng',
    'Ừ thôi',
    'dung luu',
    'Hôm nay tôi lưu thêm một luống cải',
    'Bỏ qua',
  ])('không tự lưu hay hủy: %s', (text) => {
    expect(draftCommand(text, 'PROPOSAL')).toBeNull();
  });
});

describe('smallTalk', () => {
  it.each([
    ['Xin chào', 'GREETING'],
    ['Chào bạn nhé!', 'GREETING'],
    ['Cảm ơn', 'THANKS'],
    ['Ừ cảm ơn bạn nhiều nhé', 'THANKS'],
    ['Bạn giúp được gì?', 'HELP'],
    ['Bạn có thể giúp tôi những gì', 'HELP'],
    ['Bạn làm được những việc gì vậy', 'HELP'],
    ['Nói lại đi', 'REPEAT'],
    ['Bạn đọc lại câu trả lời giúp tôi', 'REPEAT'],
  ])('%s → %s', (text, kind) => expect(smallTalk(text)).toBe(kind));

  it.each([
    'Chào bạn, cải ngọt bị sâu tơ phải làm gì?',
    'Nhắc lại lịch tưới cho cải ngọt',
    'Tôi phải làm gì',
    'Hôm nay tôi tưới nước',
    'Bạn giúp tôi ghi việc tưới nước',
  ])('có nội dung khác thì để AI hiểu: %s', (text) =>
    expect(smallTalk(text)).toBeNull(),
  );
});
