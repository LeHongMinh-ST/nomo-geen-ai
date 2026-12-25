import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportedNotDone } from '../not-done.js';

describe('reportedNotDone', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-25T03:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    'hôm nay tôi không tưới luống rau muống',
    'chiều nay tôi sẽ bón phân cho rau muống',
    'mai tôi định phun thuốc',
    'hôm qua định tưới nhưng mưa nên thôi',
    'chưa làm cỏ luống một',
    'tuần sau tôi phun thuốc',
    'mốt tôi bón phân',
    'thuốc thì mai tôi mới phun',
    'tôi chưa xuất chuồng đàn gà',
    'mai tôi xuất chuồng đàn lợn',
    'tôi định bán đàn gà',
    'hôm nay không nhặt trứng',
    'tôi chưa vắt sữa bò',
    'tôi chưa kéo lưới ao cá',
    'tôi chưa cho gà ăn',
    'tôi chưa cho gà uống thuốc',
    'mai tôi trộn thuốc vào cám cho lợn',
    'tôi chưa thay nước ao',
    'tôi phun thuốc ngày 30/12',
    'ngày 30 tháng 12 tôi đã phun thuốc',
    'Ngày ba mươi tháng mười hai, tôi phun thuốc',
    'tôi phun thuốc ngày 1/6/2027',
  ])('bỏ việc chưa xảy ra: %s', (text) => {
    expect(reportedNotDone(text, text)).toBe(true);
  });

  it.each([
    'chỉ làm cỏ chứ không tưới',
    'hôm qua tôi mới phun thuốc',
    'tôi vừa tưới cây mai mới mua',
    'tôi vừa tưới cây mai mới trồng',
    'tôi đã bón phân cho cây mai mới mua',
    'tôi tưới luống hai mươi mốt mới trồng rồi',
    'tưới rồi, mai bón',
    'tưới chưa?',
    'đúng rồi, đã tưới',
    'Ngày 20 tháng 12 tôi đã phun',
    'hôm qua tôi đã tưới nước',
    'hôm kia tôi làm cỏ luống cải ngọt',
    'hôm kia tôi hái năm cân rau muống',
    'tôi muốn khai báo thu hoạch một đàn gà',
    'tôi vừa xuất chuồng 20 con gà',
    'sáng nay cho gà ăn rồi',
    'nhặt 30 quả trứng',
    'tôi phun thuốc ngày 1/2',
    'tôi phun thuốc ngày 28/12/2025',
    'hôm nay bón 1/1 bao phân',
  ])('giữ việc đã làm hoặc câu hỏi: %s', (text) => {
    expect(reportedNotDone(text, text)).toBe(false);
  });

  it('xét theo hành động trong cùng câu nhiều mệnh đề', () => {
    const text = 'chỉ làm cỏ chứ không tưới';
    expect(reportedNotDone(text, text, 'làm cỏ')).toBe(false);
    expect(reportedNotDone(text, text, 'tưới')).toBe(true);
  });
});
