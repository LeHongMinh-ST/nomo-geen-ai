import { describe, expect, it } from 'vitest';
import type { ContextSnapshot } from '../../../../shared/context/context-snapshot.js';
import { answerScheduleQuestion } from '../schedule-question.js';

// Thứ Tư.
const TODAY = '2026-12-23';

function task(dueDate: string, title: string, unitId = 'u1') {
  return {
    id: title,
    planId: `p-${unitId}`,
    unitId,
    title,
    dueDate,
    status: 'PENDING',
  };
}

function snapshot(tasks: ReturnType<typeof task>[]): ContextSnapshot {
  return {
    units: [
      { id: 'u1', speciesLabel: 'Cải ngọt' },
      { id: 'u2', speciesLabel: 'Lúa' },
    ],
    carePlan: { available: true, upcomingTasks: tasks },
  } as unknown as ContextSnapshot;
}

const PLAN = snapshot([
  task('2026-12-21', 'Nhổ cỏ'),
  task('2026-12-23', 'Tưới nước'),
  task('2026-12-23', 'Kiểm tra sâu', 'u2'),
  task('2026-12-26', 'Bón thúc'),
  task('2026-12-29', 'Tỉa lá'),
]);
const ask = (text: string, from = PLAN) =>
  answerScheduleQuestion(text, from, TODAY)?.text;

describe('answerScheduleQuestion', () => {
  it('đọc việc hôm nay và việc quá hạn', () => {
    expect(ask('Hôm nay tôi phải làm việc gì?')).toBe(
      'Hôm nay bạn có 2 việc.\n• Cần làm: Tưới nước cho Cải ngọt; Kiểm tra sâu cho Lúa.\n• Quá hạn chưa xong: ngày 21/12 Nhổ cỏ cho Cải ngọt.',
    );
  });

  it('chia đúng tuần này, tuần sau, ngày mai', () => {
    expect(ask('Lịch chăm sóc tuần này có gì?')).toContain(
      'Tuần này bạn có 3 việc',
    );
    expect(ask('Lịch chăm sóc tuần sau thế nào')).toContain(
      'ngày 29/12 Tỉa lá',
    );
    expect(ask('Ngày mai có việc gì không?')).toBe(
      'Ngày mai bạn không có việc nào trong lịch.\n• Việc gần nhất: ngày 26/12 Bón thúc cho Cải ngọt.',
    );
  });

  it('chỉ nêu việc của cây được hỏi', () => {
    expect(ask('Hôm nay lúa cần làm gì?')).toBe(
      'Hôm nay bạn có 1 việc.\n• Cần làm: Kiểm tra sâu cho Lúa.',
    );
  });

  it('chưa có lịch thì chỉ cách tạo', () => {
    expect(ask('Hôm nay có việc gì?', snapshot([]))).toContain(
      'Lập kế hoạch chăm sóc',
    );
  });

  it.each([
    'Hôm nay lúa vàng lá làm gì?',
    'Tạo lịch chăm sóc cho cải ngọt tuần này',
    'Dời lịch tưới sang tuần sau được không?',
    'Tôi phải làm gì?',
    'Hôm nay tôi tưới nước',
    'Hôm nay cải ngọt bị sâu thì làm gì?',
  ])('không phải hỏi lịch: %s', (text) => expect(ask(text)).toBeUndefined());
});
