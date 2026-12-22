import { describe, expect, it, vi } from 'vitest';
import type { OnNavigate } from '$app/navigation';
import {
	createRouteTransitionHandler,
	resolveRouteDirection,
	setNextRouteDirection,
	skipNextRouteTransition,
} from '../route-transitions';

function createDocument({
	supported = true,
	reducedMotion = false,
}: {
	supported?: boolean;
	reducedMotion?: boolean;
} = {}) {
	const finished = Promise.withResolvers<void>();
	let updateCallback: (() => void | Promise<void>) | undefined;
	const startViewTransition = vi.fn((callback?: () => void | Promise<void>) => {
		updateCallback = callback;
		return { finished: finished.promise };
	});
	const documentElement = {
		dataset: {} as Record<string, string | undefined>,
	};
	const targetDocument = {
		documentElement,
		defaultView: {
			matchMedia: vi.fn(() => ({ matches: reducedMotion })),
		},
		startViewTransition: supported ? startViewTransition : undefined,
	} as unknown as Document;

	return {
		targetDocument,
		documentElement,
		startViewTransition,
		finishTransition: finished.resolve,
		runUpdate: async () => {
			if (!updateCallback) throw new Error('startViewTransition update callback not registered');
			await updateCallback();
		},
	};
}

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

describe('route transitions', () => {
	it('resolves forward for links/goto and back for negative popstate delta', () => {
		expect(resolveRouteDirection({ type: 'link' })).toBe('forward');
		expect(resolveRouteDirection({ type: 'goto' })).toBe('forward');
		expect(resolveRouteDirection({ type: 'form' })).toBe('forward');
		expect(resolveRouteDirection({ type: 'popstate', delta: -1 })).toBe('back');
		expect(resolveRouteDirection({ type: 'popstate', delta: 1 })).toBe('forward');
	});

	it('runs navigation inside View Transitions and sets direction while active', async () => {
		const { targetDocument, documentElement, startViewTransition, finishTransition, runUpdate } =
			createDocument();
		const handler = createRouteTransitionHandler(targetDocument);
		const navigation = createNavigation();

		const navigationDone = handler(navigation);

		expect(navigationDone).toBeInstanceOf(Promise);
		expect(documentElement.dataset.navDirection).toBe('forward');
		expect(startViewTransition).toHaveBeenCalledOnce();

		await runUpdate();
		await navigationDone;
		expect(documentElement.dataset.navDirection).toBe('forward');

		finishTransition();
		await Promise.resolve();
		expect(documentElement.dataset.navDirection).toBeUndefined();
	});

	it('waits for navigation.complete inside the transition update callback', async () => {
		const { targetDocument, runUpdate } = createDocument();
		const { promise: complete, resolve: finishNavigation } = Promise.withResolvers<void>();
		const handler = createRouteTransitionHandler(targetDocument);
		const navigation = createNavigation({ complete });

		const navigationDone = handler(navigation);
		if (!navigationDone) throw new Error('Expected a view transition promise');
		const updateDone = runUpdate();

		await navigationDone;
		let updateResolved = false;
		void updateDone.then(() => {
			updateResolved = true;
		});
		await Promise.resolve();
		expect(updateResolved).toBe(false);

		finishNavigation();
		await updateDone;
		expect(updateResolved).toBe(true);
	});

	it('uses back direction for history back', () => {
		const { targetDocument, documentElement, startViewTransition } = createDocument();
		const handler = createRouteTransitionHandler(targetDocument);

		handler(
			createNavigation({
				type: 'popstate',
				delta: -1,
				fromPath: '/design-system',
				toPath: '/',
			}),
		);

		expect(startViewTransition).toHaveBeenCalledOnce();
		expect(documentElement.dataset.navDirection).toBe('back');
	});

	it('uses an explicit direction hint once for fallback back navigations', async () => {
		const { targetDocument, documentElement, startViewTransition, finishTransition } =
			createDocument();
		const handler = createRouteTransitionHandler(targetDocument);

		setNextRouteDirection('back');
		handler(createNavigation({ type: 'link', fromPath: '/voice', toPath: '/home' }));
		expect(startViewTransition).toHaveBeenCalledOnce();
		expect(documentElement.dataset.navDirection).toBe('back');
		finishTransition();
		await Promise.resolve();

		handler(createNavigation({ type: 'link', fromPath: '/home', toPath: '/voice' }));
		expect(documentElement.dataset.navDirection).toBe('forward');
	});

	it('skips an explicitly hinted transition once for top-level menu switches', () => {
		const { targetDocument, documentElement, startViewTransition } = createDocument();
		const handler = createRouteTransitionHandler(targetDocument);

		skipNextRouteTransition();
		expect(
			handler(createNavigation({ type: 'goto', fromPath: '/home', toPath: '/ai' })),
		).toBeUndefined();
		expect(startViewTransition).not.toHaveBeenCalled();
		expect(documentElement.dataset.navDirection).toBeUndefined();

		handler(createNavigation({ type: 'link', fromPath: '/ai', toPath: '/voice' }));
		expect(startViewTransition).toHaveBeenCalledOnce();
		expect(documentElement.dataset.navDirection).toBe('forward');
	});

	it('skips shallow navigations so data updates do not animate as page changes', () => {
		const { targetDocument, startViewTransition } = createDocument();
		const handler = createRouteTransitionHandler(targetDocument);

		expect(handler(createNavigation({ shallow: true }))).toBeUndefined();
		expect(startViewTransition).not.toHaveBeenCalled();
	});

	it('skips snapshots for unsupported browsers, reduced motion and same-pathname navigations', () => {
		const unsupported = createDocument({ supported: false });
		expect(
			createRouteTransitionHandler(unsupported.targetDocument)(createNavigation()),
		).toBeUndefined();
		expect(unsupported.startViewTransition).not.toHaveBeenCalled();

		const reduced = createDocument({ reducedMotion: true });
		expect(
			createRouteTransitionHandler(reduced.targetDocument)(createNavigation()),
		).toBeUndefined();
		expect(reduced.startViewTransition).not.toHaveBeenCalled();

		const samePath = createDocument();
		expect(
			createRouteTransitionHandler(samePath.targetDocument)(createNavigation({ toPath: '/#mau' })),
		).toBeUndefined();
		expect(samePath.startViewTransition).not.toHaveBeenCalled();
	});

	it('animates between the screens that share one address', () => {
		const opened = createDocument();
		createRouteTransitionHandler(opened.targetDocument)(
			createNavigation({ toPath: '/?view=care' }),
		);
		expect(opened.startViewTransition).toHaveBeenCalledTimes(1);

		const closed = createDocument();
		setNextRouteDirection('back');
		createRouteTransitionHandler(closed.targetDocument)(createNavigation({ toPath: '/' }));
		expect(closed.startViewTransition).toHaveBeenCalledTimes(1);
	});
});
