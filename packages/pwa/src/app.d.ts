// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** The detail screen was opened from the garden, so Back returns to it. */
			fromGarden?: boolean;
		}
		// interface Platform {}
	}
}

export {};
