import type { OnNavigate } from '$app/navigation';

export type RouteDirection = 'forward' | 'back';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const SCREEN_OFFSET_PX = 32;
const SCREEN_DURATION_MS = 320;
const SCREEN_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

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
 * Direction the screen about to commit should animate with, or null when it should
 * stay still: top-level menu switches, shallow updates and same-address moves.
 * Consumes any explicit direction hint exactly once.
 */
export function noteNavigationDirection(navigation: OnNavigate): RouteDirection | null {
	const hintedDirection = nextDirection;
	nextDirection = null;
	if (hintedDirection === 'none') return null;
	if (navigation.shallow) return null;

	const from = navigation.from?.url;
	const to = navigation.to?.url;
	// Same pathname + query is the same screen (e.g. hash jumps); any other
	// route change, including `?view=` and `?case=`, moves like a screen change.
	if (
		!hintedDirection &&
		from &&
		to &&
		from.pathname === to.pathname &&
		from.search === to.search
	) {
		return null;
	}

	return hintedDirection ?? resolveRouteDirection(navigation);
}

/**
 * Slides the freshly committed screen in from the side of the move. Uses Web
 * Animations on the screen wrapper instead of the View Transitions API: the
 * latter snapshots the loading state and breaks compositing on iOS.
 */
export function animateScreen(
	element: Element | null | undefined,
	direction: RouteDirection,
): void {
	if (!element || typeof (element as HTMLElement).animate !== 'function') return;
	const view = element.ownerDocument?.defaultView;
	const reducedMotion =
		typeof view?.matchMedia === 'function' && view.matchMedia(REDUCED_MOTION_QUERY).matches;
	if (reducedMotion) return;

	const offset = direction === 'forward' ? SCREEN_OFFSET_PX : -SCREEN_OFFSET_PX;
	(element as HTMLElement).animate(
		[
			{ transform: `translate3d(${offset}px, 0, 0)`, opacity: 0.5 },
			{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
		],
		{ duration: SCREEN_DURATION_MS, easing: SCREEN_EASING },
	);
}
