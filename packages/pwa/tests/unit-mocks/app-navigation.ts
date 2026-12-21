import { page } from './app-state';

export async function goto(..._args: unknown[]): Promise<void> {}

export async function replaceState(url: string | URL, state?: unknown): Promise<void> {
	page.url = new URL(String(url), page.url.href);
	if (state !== undefined) page.state = (state ?? {}) as Record<string, unknown>;
}

export function onNavigate(..._args: unknown[]): void {}

export function afterNavigate(..._args: unknown[]): void {}

export async function preloadData(..._args: unknown[]): Promise<void> {}

export async function preloadCode(..._args: unknown[]): Promise<void> {}
