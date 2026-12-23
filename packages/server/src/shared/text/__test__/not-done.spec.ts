import { describe, expect, it } from 'vitest';
import { saidNotDone } from '../not-done.js';

describe('saidNotDone', () => {
  it.each([
    'hôm nay tôi không tưới luống rau muống',
    'chiều nay tôi sẽ bón phân cho rau muống',
    'mai tôi định phun thuốc',
    'hôm qua định tưới nhưng mưa nên thôi',
    'chưa làm cỏ luống một',
    'tuần sau tôi phun thuốc',
    'mốt tôi bón phân',
  ])('bỏ việc chưa xảy ra: %s', (text) => {
    expect(saidNotDone(text)).toBe(true);
  });

  it.each([
    'chỉ làm cỏ chứ không tưới',
    'tưới rồi, mai bón',
    'tưới chưa?',
    'đúng rồi, đã tưới',
    'Ngày 20 tháng 12 tôi đã phun',
    'hôm qua tôi đã tưới nước',
    'hôm kia tôi làm cỏ luống cải ngọt',
    'hôm kia tôi hái năm cân rau muống',
  ])('giữ việc đã làm hoặc câu hỏi: %s', (text) => {
    expect(saidNotDone(text)).toBe(false);
  });

  it('xét theo hành động trong cùng câu nhiều mệnh đề', () => {
    const text = 'chỉ làm cỏ chứ không tưới';
    expect(saidNotDone(text, 'làm cỏ')).toBe(false);
    expect(saidNotDone(text, 'tưới')).toBe(true);
  });
});
