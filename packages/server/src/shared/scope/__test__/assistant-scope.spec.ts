import { describe, expect, it } from 'vitest';
import {
  hasExplicitWeatherPhrase,
  isScopeRefusalText,
  OUT_OF_SCOPE_PREFIX,
} from '../assistant-scope.js';

describe('assistant scope prompt contract', () => {
  it('recognizes only explicit weather wording for the planner-bypass route', () => {
    expect(hasExplicitWeatherPhrase('Thời tiết hôm nay thế nào?')).toBe(true);
    expect(hasExplicitWeatherPhrase('Dự báo thời tiết ngày mai ra sao?')).toBe(
      true,
    );
    expect(hasExplicitWeatherPhrase('Giá cà phê hôm nay bao nhiêu?')).toBe(
      false,
    );
    expect(hasExplicitWeatherPhrase('Trời mưa không?')).toBe(false);
  });

  it('recognizes the exact web-prompt scope refusal', () => {
    expect(isScopeRefusalText(OUT_OF_SCOPE_PREFIX)).toBe(true);
    expect(isScopeRefusalText(`${OUT_OF_SCOPE_PREFIX} Bạn hỏi lại nhé.`)).toBe(
      true,
    );
    expect(isScopeRefusalText('Mình chưa có dữ liệu.')).toBe(false);
  });
});
