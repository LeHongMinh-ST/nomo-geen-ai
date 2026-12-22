/** Scrolls a sideways strip, and nothing else on the page, so that one item sits in its middle. */
export function centerChild(strip: HTMLElement | undefined, index: number): void {
	const child = strip?.children[index];
	if (!strip || !(child instanceof HTMLElement)) return;
	strip.scrollTo?.({
		left: child.offsetLeft - (strip.clientWidth - child.offsetWidth) / 2,
		behavior: 'smooth',
	});
}
