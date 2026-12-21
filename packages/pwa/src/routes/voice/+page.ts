import { redirect } from '@sveltejs/kit';

/** Photo capture deep links share the canonical /diagnosis flow instead of a second contract. */
export function load({ url }: { url: URL }) {
	if (url.searchParams.get('capture') !== '1') return {};
	const params = new URLSearchParams(url.search);
	params.set('capture', '1');
	redirect(307, `/diagnosis?${params.toString()}`);
}
