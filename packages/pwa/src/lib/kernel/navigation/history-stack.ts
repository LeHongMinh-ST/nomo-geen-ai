/**
 * In-app navigation stack used to decide whether a "back" control can traverse browser history
 * (and by how many entries) or must fall back to a directional goto.
 */
export interface NavigationRecord {
	type: string;
	path: string;
	delta?: number;
}

let entries: string[] = [];
let cursor = -1;

function pathnameOf(href: string): string {
	const clean = href.split(/[?#]/, 1)[0] || '/';
	return clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
}

export function resetNavigationHistory(): void {
	entries = [];
	cursor = -1;
}

export function trackNavigation(record: NavigationRecord): void {
	const path = record.path;
	if (!path) return;

	if (record.type === 'enter' || cursor < 0) {
		entries = [path];
		cursor = 0;
		return;
	}

	if (record.type === 'popstate') {
		const next = cursor + (record.delta ?? 0);
		if (next >= 0 && next < entries.length) {
			cursor = next;
			return;
		}
		entries = [path];
		cursor = 0;
		return;
	}

	entries = entries.slice(0, cursor + 1);
	entries.push(path);
	cursor = entries.length - 1;
}

export function canGoBack(): boolean {
	return cursor > 0;
}

/** Negative history delta that lands on the closest earlier entry matching `href`, or null. */
export function backDeltaTo(href: string): number | null {
	const target = pathnameOf(href);
	for (let i = cursor - 1; i >= 0; i -= 1) {
		if (pathnameOf(entries[i]) === target) return i - cursor;
	}
	return null;
}
