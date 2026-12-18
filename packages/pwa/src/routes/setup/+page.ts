import { redirect } from '@sveltejs/kit';

/** Legacy mock setup path: the AI-first MVP declares data through /ai. */
export function load() {
	redirect(307, '/ai');
}
