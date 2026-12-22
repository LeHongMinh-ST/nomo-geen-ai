import { describe, expect, it, vi } from 'vitest';
import type { OnNavigate } from '$app/navigation';
import {
	animateScreen,
	noteNavigationDirection,
	resolveRouteDirection,
	setNextRouteDirection,
	skipNextRouteTransition,
} from '../route-transitions';

function createNavigation(
	overrides: Partial<OnNavigate> & { fromPath?: string; toPath?: string } = {},
): OnNavigate {
	const { fromPath = '/', toPath = '/design-system', ...rest } = overrides;
	return {
		type: 'goto',
		from: {
			url: new URL(`http://localhost${fromPath}`),
			params: {},
			route: { id: fromPath },
			scroll: { x: 0, y: 0 },
		},
		to: {
			url: new URL(`http://localhost${toPath}`),
			params: {},
			route: { id: toPath },
			scroll: { x: 0, y: 0 },
		},
		complete: Promise.resolve(),
		willUnload: false,
		shallow: false,
		...rest,
	} as OnNavigate;
}

function createScreen(animate = vi.fn()) {
	const element = document.createElement('div');
	Object.defineProperty(element, 'animate', { value: animate, configurable: true });
	return { element, animate };
}

describe('route transitions', () => {
	it('resolves forward for links/goto and back for negative popstate delta', () => {
		expect(resolveRouteDirection({ type: 'link' })).toBe('forward');
		expect(resolveRouteDirection({ type: 'goto' })).toBe('forward');
		expect(resolveRouteDirection({ type: 'form' })).toBe('forward');
		expect(resolveRouteDirection({ type: 'popstate', delta: -1 })).toBe('back');
		expect(resolveRouteDirection({ type: 'popstate', delta: 1 })).toBe('forward');
	});

	it('notes forward for links/goto and back for history back', () => {
		expect(noteNavigationDirection(createNavigation({ type: 'link' }))).toBe('forward');
		expect(
			noteNavigationDirection(
				createNavigation({
					type: 'popstate',
					delta: -1,
					fromPath: '/design-system',
					toPath: '/',
				}),
			),
		).toBe('back');
	});

	it('uses an explicit direction hint once for fallback back navigations', () => {
		setNextRouteDirection('back');
		expect(noteNavigationDirection(createNavigation({ fromPath: '/voice', toPath: '/home' }))).toBe(
			'back',
		);
		expect(noteNavigationDirection(createNavigation({ fromPath: '/home', toPath: '/voice' }))).toBe(
			'forward',
		);
	});

	it('skips an explicitly hinted transition once for top-level menu switches', () => {
		skipNextRouteTransition();
		expect(
			noteNavigationDirection(createNavigation({ fromPath: '/home', toPath: '/ai' })),
		).toBeNull();
		expect(noteNavigationDirection(createNavigation({ fromPath: '/ai', toPath: '/voice' }))).toBe(
			'forward',
		);
	});

	it('skips shallow navigations so data updates do not animate as page changes', () => {
		expect(noteNavigationDirection(createNavigation({ shallow: true }))).toBeNull();
	});

	it('skips same-pathname navigations unless they open another view', () => {
		expect(noteNavigationDirection(createNavigation({ toPath: '/#mau' }))).toBeNull();
		expect(noteNavigationDirection(createNavigation({ toPath: '/?view=care' }))).toBe('forward');
		expect(
			noteNavigationDirection(
				createNavigation({ fromPath: '/capture', toPath: '/capture?case=abc' }),
			),
		).toBe('forward');
	});

	it('slides the freshly committed screen in from the side of the move', () => {
		const forward = createScreen();
		animateScreen(forward.element, 'forward');
		expect(forward.animate).toHaveBeenCalledWith(
			[
				{ transform: 'translate3d(32px, 0, 0)', opacity: 0.5 },
				{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
			],
			expect.objectContaining({ duration: 320 }),
		);

		const back = createScreen();
		animateScreen(back.element, 'back');
		expect(back.animate).toHaveBeenCalledWith(
			[
				{ transform: 'translate3d(-32px, 0, 0)', opacity: 0.5 },
				{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
			],
			expect.objectContaining({ duration: 320 }),
		);
	});

	it('skips the animation for reduced motion, missing elements and unsupported browsers', () => {
		vi.spyOn(window, 'matchMedia').mockReturnValue({
			matches: true,
		} as MediaQueryList);
		const reduced = createScreen();
		animateScreen(reduced.element, 'forward');
		expect(reduced.animate).not.toHaveBeenCalled();
		vi.restoreAllMocks();

		const plain = document.createElement('div');
		Object.defineProperty(plain, 'animate', { value: undefined, configurable: true });
		expect(() => animateScreen(plain, 'back')).not.toThrow();
		expect(() => animateScreen(null, 'forward')).not.toThrow();
	});
});
