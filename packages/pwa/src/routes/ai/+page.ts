import { redirect } from '@sveltejs/kit';

/** Legacy AI Center path: the unified assistant now lives at /voice. */
export function load({ url }: { url: URL }) {
	redirect(307, `/voice${url.search}`);
}
