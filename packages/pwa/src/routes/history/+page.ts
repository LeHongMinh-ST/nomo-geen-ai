import { redirect } from '@sveltejs/kit';

/** Canonical diagnosis history lives in the diagnosis dashboard history tab. */
export function load({ url }: { url: URL }) {
	const params = new URLSearchParams(url.search);
	params.set('view', 'history');
	redirect(307, `/diagnosis?${params.toString()}`);
}
