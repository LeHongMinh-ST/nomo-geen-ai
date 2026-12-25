import { describe, expect, it } from 'vitest';
import { OUT_OF_SCOPE_PREFIX } from '../../domain/assistant-scope.js';
import { isScopeRefusalText, withoutFertilizerDoses } from '../web-answer.js';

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

describe('isScopeRefusalText', () => {
  it('recognizes the exact web-prompt scope refusal', () => {
    expect(isScopeRefusalText(OUT_OF_SCOPE_PREFIX)).toBe(true);
    expect(isScopeRefusalText(`${OUT_OF_SCOPE_PREFIX} Bạn hỏi lại nhé.`)).toBe(
      true,
    );
    expect(isScopeRefusalText('Mình chưa có dữ liệu.')).toBe(false);
  });
});
