import { error } from '@sveltejs/kit';

/** `/design-system?error=400|404|500` shows the real error page for that status. */
export function load({ url }: { url: URL }) {
	const status = Number(url.searchParams.get('error'));
	if (status === 400 || status === 404 || status === 500) error(status, 'Preview');
	return {};
}
