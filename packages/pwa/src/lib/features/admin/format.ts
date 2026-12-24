export function formatVnd(value: number): string {
	return `${new Intl.NumberFormat('vi-VN').format(value)} ₫`;
}

export function formatDate(value: string | null | undefined): string {
	if (!value) return '—';
	return value.slice(0, 10).split('-').reverse().join('/');
}

export function formatDateTime(value: string | null | undefined): string {
	if (!value) return '—';
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	const pad = (part: number) => String(part).padStart(2, '0');
	return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function limitLabel(value: number | null | undefined): string {
	return value === null || value === undefined ? 'Không giới hạn' : String(value);
}

export function planStatusTone(status: string): 'draft' | 'success' | 'danger' | 'warning' {
	if (status === 'ACTIVE') return 'success';
	if (status === 'DRAFT') return 'draft';
	return 'draft';
}

export function subscriptionStatusTone(status: string): 'warning' | 'success' | 'danger' | 'draft' {
	if (status === 'PENDING') return 'warning';
	if (status === 'ACTIVE') return 'success';
	if (status === 'REJECTED') return 'danger';
	return 'draft';
}

/** Days from today to a YYYY-MM-DD business date; negative means overdue. */
export function daysFromToday(date: string | null | undefined): number | null {
	if (!date) return null;
	const target = new Date(`${date.slice(0, 10)}T00:00:00+07:00`);
	if (Number.isNaN(target.getTime())) return null;
	const now = new Date();
	const today = new Date(
		`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T00:00:00+07:00`,
	);
	return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function parseDateParts(date: string): [number, number, number] {
	const [year, month, day] = date.split('-').map(Number);
	return [year ?? 0, month ?? 1, day ?? 1];
}

function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function todayVietnamDate(): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

export function addCalendarMonths(date: string, months: number): string {
	const [year, month, day] = parseDateParts(date);
	const total = year * 12 + (month - 1) + months;
	const targetYear = Math.floor(total / 12);
	const targetMonth = (total % 12) + 1;
	const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
	return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

export function addCalendarDays(date: string, days: number): string {
	const [year, month, day] = parseDateParts(date);
	const value = new Date(Date.UTC(year, month - 1, day + days));
	return value.toISOString().slice(0, 10);
}

/** Last usable day for a subscription starting `startsOn` for `months`. */
export function subscriptionExpiresOn(startsOn: string, months: number): string {
	return addCalendarDays(addCalendarMonths(startsOn, months), -1);
}
