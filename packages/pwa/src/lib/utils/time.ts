/** Date/time label helpers shared by server-backed screens. */

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

function dayKey(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parse(value: string | null | undefined): Date | null {
	if (!value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** `HH:MM · Hôm nay`, `HH:MM · Hôm qua`, or `dd/mm/yyyy`. */
export function formatTimeLabel(value: string | null | undefined, now = new Date()): string {
	const date = parse(value);
	if (!date) return '';
	const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
	const key = dayKey(date);
	const today = dayKey(now);
	const yesterday = new Date(now);
	yesterday.setDate(now.getDate() - 1);
	if (key === today) return `${time} · Hôm nay`;
	if (key === dayKey(yesterday)) return `${time} · Hôm qua`;
	return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** `Hôm nay`, `Ngày mai`, or `dd/mm/yyyy`. */
export function formatDateLabel(value: string | null | undefined, now = new Date()): string {
	const date = parse(value);
	if (!date) return '';
	const key = dayKey(date);
	const today = dayKey(now);
	const tomorrow = new Date(now);
	tomorrow.setDate(now.getDate() + 1);
	if (key === today) return 'Hôm nay';
	if (key === dayKey(tomorrow)) return 'Ngày mai';
	return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** Weekday label for a weather daily item (`Thứ Hai`…`Chủ Nhật`). */
export function formatWeekdayLabel(value: string | null | undefined): string {
	const date = parse(value);
	if (!date) return '';
	const labels = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
	return labels[date.getDay()];
}
