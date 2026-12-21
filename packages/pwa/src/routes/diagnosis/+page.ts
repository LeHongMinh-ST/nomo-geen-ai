import { redirect } from '@sveltejs/kit';

/**
 * The old capture/history screens stay the primary UI.
 * Case deep links keep `/diagnosis?case=...` for the result view.
 */
export function load({ url }: { url: URL }) {
	const caseId = url.searchParams.get('case')?.trim();
	if (caseId) return {};
	if (url.searchParams.get('view') === 'history') {
		redirect(307, '/history');
	}
	const query = url.search;
	redirect(307, `/capture${query}`);
}
