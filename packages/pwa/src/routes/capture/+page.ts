import { redirect } from '@sveltejs/kit';

/** Legacy capture route now opens the unified diagnosis photo flow with its query context. */
export function load({ url }: { url: URL }) {
	redirect(307, `/diagnosis${url.search}`);
}
