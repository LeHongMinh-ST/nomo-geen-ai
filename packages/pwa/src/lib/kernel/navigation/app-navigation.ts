import { goto } from '$app/navigation';
import { backDeltaTo, canGoBack } from './history-stack';
import { setNextRouteDirection } from './route-transitions';

function navigateBackTo(href: string): void {
	setNextRouteDirection('back');
	void goto(href, { replaceState: true });
}

/** Back to the previous in-app screen, or to `fallbackHref` when opened directly. */
export function goBack(fallbackHref: string): void {
	if (canGoBack()) {
		history.back();
		return;
	}
	navigateBackTo(fallbackHref);
}

/** Return to a known earlier screen (e.g. home) with the back transition. */
export function goBackTo(href: string): void {
	const delta = backDeltaTo(href);
	if (delta !== null && delta < 0) {
		history.go(delta);
		return;
	}
	navigateBackTo(href);
}
