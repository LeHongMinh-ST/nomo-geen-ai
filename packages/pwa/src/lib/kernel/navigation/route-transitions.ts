import type { OnNavigate } from '$app/navigation';

export type RouteDirection = 'forward' | 'back';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

let nextDirection: RouteDirection | 'none' | null = null;

/** Forces the direction for the next client-side navigation (e.g. a fallback goto for "back"). */
export function setNextRouteDirection(direction: RouteDirection): void {
	nextDirection = direction;
}

/** Skips the next route transition (used when switching top-level menu pages). */
export function skipNextRouteTransition(): void {
	nextDirection = 'none';
}

/**
 * Back/forward history navigations move backward; links, forms and goto move forward.
 * SvelteKit reports a negative delta when traversing back through history.
 */
export function resolveRouteDirection(
	navigation: Pick<OnNavigate, 'type'> & { delta?: number },
): RouteDirection {
	if (navigation.type === 'popstate' && (navigation.delta ?? 0) < 0) return 'back';
	return 'forward';
}

/**
 * Creates the SvelteKit `onNavigate` callback that runs client-side route changes inside
 * the View Transitions API. The direction attribute drives the native-like CSS animations
 * in `route-transitions.css`; unsupported browsers and reduced-motion users get instant,
 * accessible navigation without a transition.
 */
export function createRouteTransitionHandler(targetDocument?: Document) {
	let sequence = 0;

	return (navigation: OnNavigate): Promise<void> | undefined => {
		const hintedDirection = nextDirection;
		nextDirection = null;
		if (hintedDirection === 'none') return;

		const doc = targetDocument ?? (typeof document === 'undefined' ? undefined : document);
		if (!doc || typeof doc.startViewTransition !== 'function') return;
		if (navigation.shallow) return;

		const from = navigation.from?.url;
		const to = navigation.to?.url;
		// `?view=` opens another full screen on the same address, so it moves like a route.
		if (
			!hintedDirection &&
			from &&
			to &&
			from.pathname === to.pathname &&
			from.searchParams.get('view') === to.searchParams.get('view')
		) {
			return;
		}

		const view = doc.defaultView;
		const reducedMotion =
			typeof view?.matchMedia === 'function' && view.matchMedia(REDUCED_MOTION_QUERY).matches;
		if (reducedMotion) return;

		const root = doc.documentElement;
		const currentSequence = ++sequence;
		root.dataset.navDirection = hintedDirection ?? resolveRouteDirection(navigation);

		const clearDirection = () => {
			if (sequence === currentSequence) {
				delete root.dataset.navDirection;
			}
		};

		const { promise, resolve } = Promise.withResolvers<void>();
		try {
			const transition = doc.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
			transition.finished.then(clearDirection, clearDirection);
		} catch {
			clearDirection();
			resolve();
		}
		return promise;
	};
}
