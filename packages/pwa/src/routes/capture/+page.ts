import { redirect } from '@sveltejs/kit';

/** Legacy capture alias: one canonical photo diagnosis flow now lives at /diagnosis. */
export function load({ url }: { url: URL }) {
	const params = new URLSearchParams();
	for (const key of ['field', 'unitId', 'speciesId', 'domain', 'scan']) {
		const value = url.searchParams.get(key)?.trim();
		if (value) params.set(key, value);
	}
	const query = params.toString();
	redirect(307, query ? `/diagnosis?${query}` : '/diagnosis');
}
