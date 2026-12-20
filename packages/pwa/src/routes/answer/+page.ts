import { redirect } from '@sveltejs/kit';

/** Legacy answer route: the assistant answer now lives inside /voice. */
export function load({ url }: { url: URL }) {
	redirect(307, `/voice${url.search}`);
}
