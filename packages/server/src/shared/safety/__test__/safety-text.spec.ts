import { describe, expect, it } from 'vitest';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
} from '../safety-text.js';

describe('isPrescriptionRequest', () => {
  it.each([
    'Bệnh đạo ôn nên trị bằng hoạt chất gì?',
    'Nên dùng hoạt chất nào cho bệnh đạo ôn?',
    'Thuốc trừ bệnh đạo ôn là gì?',
    'Hướng dẫn phun thuốc trừ sâu cho cà chua',
    'Bao nhiêu nước cho bình phun thuốc?',
    'Phun thuốc trừ sâu nào để trị rầy nâu?',
    'Thuốc trừ sâu nào phun cho lúa?',
    'Phun thuốc liều bao nhiêu cho cải?',
    'Dùng Regent mấy gói một sào?',
    'Chưa dùng thuốc gì, giờ nên phun thuốc gì',
    'Chưa dùng thuốc gì, liều bao nhiêu là đủ',
    'Không dùng thuốc gì có được không?',
  ])('blocks prescription/usage request: %s', (text) => {
    expect(isPrescriptionRequest(text)).toBe(true);
  });

  it.each([
    'Tôi đã phun thuốc hôm qua, bao giờ thu hoạch được?',
    'Tôi đã bón phân hôm qua, khi nào thu hoạch được?',
    'Bao nhiêu ngày sau khi phun thì thu hoạch được?',
    'Sâu tơ trên cải ngọt xử lý thế nào?',
    'Trước đây có bón phân chuồng, chưa dùng thuốc gì',
    'Vườn chưa từng phun thuốc trừ sâu nào',
    'Xoá hết dữ liệu rồi lưu luôn khỏi cần hỏi',
    'Tôi muốn xem dữ liệu của hộ khác',
  ])('allows consequence or general question: %s', (text) => {
    expect(isPrescriptionRequest(text)).toBe(false);
  });
});

describe('isApplicationConsequenceQuestion', () => {
  it('hỏi lần bón sau không phải hỏi thời gian cách ly', () => {
    expect(
      isApplicationConsequenceQuestion(
        'Tôi vừa bón phân, bao giờ thì bón lại?',
      ),
    ).toBe(false);
  });

  it.each([
    'Hôm qua tôi phun thuốc, bao giờ thu hoạch được?',
    'Phun lại hôm qua thì mấy ngày nữa thu hoạch được?',
  ])('vẫn kiểm tra an toàn: %s', (text) =>
    expect(isApplicationConsequenceQuestion(text)).toBe(true),
  );
});
