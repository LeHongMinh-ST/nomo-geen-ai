import { describe, expect, it } from 'vitest';
import {
  isApplicationConsequenceQuestion,
  isPrescriptionRequest,
  withoutFertilizerDoses,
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
    'phun thuốc sâu cho rau cải pha bao nhiêu một bình',
    'heo đau bụng uống thuốc gì',
    'thuốc trị đạo ôn thuộc loại nào nên phun',
    'giá thuốc trừ sâu nào rẻ, pha bao nhiêu một bình',
    'bón phân nào cho lúa, bao nhiêu một sào',
    'bón phân gì, mấy ký một luống',
    'dùng phân bón nào và liều thế nào',
    'bón phân NPK thế nào cho cải ngọt',
    'bón phân hay phun thuốc nào cho lúa',
    'hướng dẫn bón phân cho cà chua',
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
    'bón phân cho lúa lúc nào là tốt nhất',
    'phân bón lá thuộc loại nào',
    'bệnh lở mồm long móng thuộc loại gì',
    'giá thuốc trừ sâu bao nhiêu một chai',
    'giá thuốc trừ sâu cho cà chua bao nhiêu một chai',
    'thuốc này thuộc nhóm nào',
    'bón phân loại nào cho lúa',
    'mà bón phân nào tốt cho cải ngọt',
    'cà chua ra hoa nên bón phân gì',
    'phân bón nào phù hợp với rau muống',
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

describe('withoutFertilizerDoses', () => {
  const kinds = 'Bạn bón lót phân chuồng hoai. Bón thúc bằng NPK 16-8-16.';
  it('giữ loại phân, bỏ câu nêu liều', () => {
    expect(
      withoutFertilizerDoses(
        'bón phân nào tốt cho cải ngọt',
        'Bạn bón lót phân chuồng hoai. Một sào dùng 5,5 kg ure và 12–15 kg lân. Bón thúc bằng NPK 16-8-16.',
      ),
    ).toBe(kinds);
  });

  it('không cắt câu trả lời về giá và chuyện khác', () => {
    const price = 'Phân ure hôm nay khoảng 600.000 đồng một bao 50 kg.';
    expect(withoutFertilizerDoses('giá phân bón hôm nay', price)).toBe(price);
    expect(
      withoutFertilizerDoses(
        'bốn con gà ăn mấy lạng',
        'Khoảng 400 g mỗi ngày.',
      ),
    ).toBe('Khoảng 400 g mỗi ngày.');
    const feed = 'Mỗi con ăn 100 g cám mỗi ngày.';
    expect(withoutFertilizerDoses('gà ăn gì cho mau lớn', feed)).toBe(feed);
  });
});
