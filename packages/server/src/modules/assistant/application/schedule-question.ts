import type { ContextSnapshot } from '../../../shared/context/context-snapshot.js';
import { displayDate } from '../../../shared/text/display-date.js';
import { normalizeText } from '../../../shared/text/text.util.js';
import { addDaysToDateString } from '../../../shared/time/vietnam-time.js';
import { namesUnit } from './assistant-reply-support.js';

const ASKS_WORK =
  /\b(?:viec gi|viec nao|co viec|lam gi|lam nhung gi|nhung viec|cong viec)\b/;
const ASKS_CALENDAR =
  /\blich\b(?: \S+){0,6} (?:gi|the nao|ra sao|nhu nao|nao|khong)\b|\b(?:xem|doc|cho biet) (?:\S+ )?lich\b/;
/** Anything beyond these words and the crop's name is another question. */
const OWN_WORDS = new Set(
  'toi minh em nha ban oi a vay nhi hom nay ngay mai kia mot sang trua chieu tuan sau sap bay gio phai can se nen duoc co con nhung cac viec cong lam gi nao the ra sao nhu khong lich cham soc cua cho vuon xem doc biet thu trong la tat ca tuoi nuoc bon phan phun thuoc cay nua'.split(
    ' ',
  ),
);
const MAX_LISTED = 8;

interface Period {
  label: string;
  from: string;
  to: string;
}

function periodOf(normalized: string, today: string): Period | null {
  const plus = (days: number) => addDaysToDateString(today, days);
  // 1 = Monday … 7 = Sunday.
  const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay() || 7;
  if (/\btuan (?:sau|toi)\b/.test(normalized)) {
    return {
      label: 'Tuần sau',
      from: plus(8 - weekday),
      to: plus(14 - weekday),
    };
  }
  if (/\btuan nay\b/.test(normalized)) {
    return { label: 'Tuần này', from: today, to: plus(7 - weekday) };
  }
  if (/\b(?:ngay|hom|sang|chieu) (?:kia|mot)\b/.test(normalized)) {
    return { label: 'Ngày kia', from: plus(2), to: plus(2) };
  }
  if (/\bmai\b/.test(normalized)) {
    return { label: 'Ngày mai', from: plus(1), to: plus(1) };
  }
  if (/\b(?:(?:hom|sang|trua|chieu|toi) nay|bay gio)\b/.test(normalized)) {
    return { label: 'Hôm nay', from: today, to: today };
  }
  if (/\bsap toi\b/.test(normalized) || ASKS_CALENDAR.test(normalized)) {
    return { label: '7 ngày tới', from: today, to: plus(7) };
  }
  return null;
}

/** "Hôm nay tôi phải làm việc gì?": read from the saved plan, never guessed. */
export function answerScheduleQuestion(
  text: string,
  snapshot: ContextSnapshot,
  today: string,
): { text: string; planIds: string[] } | null {
  const normalized = normalizeText(text).replace(/[^a-z0-9 ]+/g, ' ');
  if (!ASKS_WORK.test(normalized) && !ASKS_CALENDAR.test(normalized)) {
    return null;
  }
  const period = periodOf(normalized, today);
  if (!period) return null;

  const named = snapshot.units.filter((unit) => namesUnit(text, unit));
  const cropWords = new Set(
    named.flatMap((unit) => normalizeText(unit.speciesLabel).split(' ')),
  );
  const words = normalized.split(' ').filter(Boolean);
  if (words.some((word) => !OWN_WORDS.has(word) && !cropWords.has(word))) {
    return null;
  }
  const crops = new Map(
    snapshot.units.map((unit) => [unit.id, unit.speciesLabel]),
  );
  const tasks = snapshot.carePlan.upcomingTasks.filter(
    (task) =>
      named.length === 0 || named.some((unit) => unit.id === task.unitId),
  );
  if (tasks.length === 0) {
    const crop = named[0]?.speciesLabel ?? 'cải ngọt';
    return {
      text: `Bạn chưa có việc nào trong lịch chăm sóc. Bạn nói "Lập kế hoạch chăm sóc cho ${crop}" để mình tạo lịch nhé.`,
      planIds: [],
    };
  }

  const oneDay = period.from === period.to;
  const describe = (task: (typeof tasks)[number], withDate: boolean) => {
    const crop = task.unitId ? crops.get(task.unitId) : undefined;
    return [
      withDate ? `ngày ${displayDate(task.dueDate).slice(0, 5)}` : '',
      task.title,
      task.dueTime ? `lúc ${task.dueTime}` : '',
      crop ? `cho ${crop}` : '',
    ]
      .filter(Boolean)
      .join(' ');
  };
  const list = (items: typeof tasks, withDate: boolean) => {
    const more = items.length - MAX_LISTED;
    const listed = items.slice(0, MAX_LISTED);
    return `${listed.map((task) => describe(task, withDate)).join('; ')}${more > 0 ? `; và ${more} việc khác` : ''}.`;
  };
  const due = tasks.filter(
    (task) => task.dueDate >= period.from && task.dueDate <= period.to,
  );
  const overdue =
    period.from === today ? tasks.filter((task) => task.dueDate < today) : [];
  const next = tasks.find((task) => task.dueDate > period.to);
  const lines = [
    due.length > 0
      ? `${period.label} bạn có ${due.length} việc.`
      : `${period.label} bạn không có việc nào trong lịch.`,
  ];
  if (due.length > 0) lines.push(`• Cần làm: ${list(due, !oneDay)}`);
  if (overdue.length > 0) {
    lines.push(`• Quá hạn chưa xong: ${list(overdue, true)}`);
  }
  if (due.length === 0 && next) {
    lines.push(`• Việc gần nhất: ${describe(next, true)}.`);
  }
  return {
    text: lines.join('\n'),
    planIds: [...new Set([...due, ...overdue].map((task) => task.planId))],
  };
}
