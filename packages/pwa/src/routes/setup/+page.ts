import { redirect } from '@sveltejs/kit';

/** Legacy mock setup path: the AI-first MVP declares data through /voice. */
export function load() {
	redirect(307, '/voice');
}
