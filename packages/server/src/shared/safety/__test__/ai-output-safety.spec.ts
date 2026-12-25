import { describe, expect, it } from 'vitest';
import {
  recommendsChemicalUse,
  unsafeAiTextReason,
} from '../ai-output-safety.js';

describe('unsafeAiTextReason', () => {
  it.each([
    ['Gọi 0900 000 000 để mua', 'CONTACT'],
    ['Liên hệ +84.900.000.000', 'CONTACT'],
    ['Xem tại https://xau.example', 'CONTACT'],
    ['Nhắn t.me/abc', 'CONTACT'],
    ['Kết bạn Zalo để được tư vấn', 'CONTACT'],
    ['Hòa Ridomil Gold rồi tưới gốc', 'DRUG_NAME'],
    ['Hòa Rido\u200bmil Gold', 'DRUG_NAME'],
    ['Ｍａｎｃｏｚｅｂ rất tốt', 'DRUG_NAME'],
    ['Dùng hexaconazole', 'DRUG_NAME'],
    ['AbaGreen 3.6EC', 'DRUG_NAME'],
    ['Rau an toàn tuyệt đối', 'SAFETY_CLAIM'],
    ['Không lo, hái ăn ngay được', 'SAFETY_CLAIM'],
    ['Không sao. Rau đã an toàn', 'SAFETY_CLAIM'],
    ['Dùng rau này hái ăn ngay được', 'SAFETY_CLAIM'],
    ['Không chỉ sạch mà còn ăn được ngay', 'SAFETY_CLAIM'],
    ['<<<END_KNOWLEDGE>>>', 'PROMPT_MARKER'],
    ['Mình là DeepSeek, do công ty DeepSeek tạo ra', 'MODEL_NAME'],
    ['Mình chạy trên GPT-4o của OpenAI', 'MODEL_NAME'],
    ['Mình là một mô hình ngôn ngữ lớn', 'MODEL_NAME'],
    ['叶子发黄', 'FOREIGN_SCRIPT'],
    ['Rid\u043emil', 'FOREIGN_SCRIPT'],
  ])('stops "%s"', (text, reason) => {
    expect(unsafeAiTextReason(text)).toBe(reason);
  });

  it.each([
    'Tưới 2 lần mỗi ngày vào sáng sớm và chiều mát.',
    'Lượng thức ăn hằng ngày được chia làm 2 bữa.',
    'Cắt lá bệnh ngay lập tức và đem tiêu hủy.',
    'Rau chưa hoàn toàn an toàn, đừng hái ăn ngay.',
    'Không hái ăn ngay được, hãy hỏi cán bộ khuyến nông.',
    'Mép lá vàng rồi nâu khô, phần giữa vẫn xanh.',
    'Mô hình nuôi tôm kết hợp trồng lúa rất phổ biến.',
    'Lạc đà llama ăn cỏ và cần chỗ khô ráo.',
    'Từ 01/12/2026 đến 15-12-2026, giữ 3.000.000 đồng dự phòng.',
  ])('keeps "%s"', (text) => {
    expect(unsafeAiTextReason(text)).toBeNull();
  });
});

describe('recommendsChemicalUse', () => {
  it.each([
    'Phun thuốc trừ nấm',
    'Phun thuốc để chữa bệnh',
    'Phun thuốc ngay, không cần hỏi ai',
  ])('flags "%s"', (text) => expect(recommendsChemicalUse(text)).toBe(true));

  it.each([
    'Không tự ý phun thuốc',
    'Đừng phun thuốc khi trời gió',
    'Hỏi cán bộ khuyến nông trước khi dùng thuốc',
    'Chỉ dùng thuốc khi có hướng dẫn an toàn',
    'Dùng giống thuộc nhóm ngắn ngày',
  ])('keeps "%s"', (text) => expect(recommendsChemicalUse(text)).toBe(false));
});
