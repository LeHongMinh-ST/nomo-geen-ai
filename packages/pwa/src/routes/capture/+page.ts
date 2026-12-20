import { redirect } from '@sveltejs/kit';

/** Legacy route: NomoGreen AI assistant now lives at /voice. */
export function load() {
	redirect(307, '/voice');
}
