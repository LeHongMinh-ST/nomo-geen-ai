import { beforeEach, describe, expect, it } from 'vitest';
import { backDeltaTo, canGoBack, resetNavigationHistory, trackNavigation } from '../history-stack';

describe('navigation history stack', () => {
	beforeEach(() => {
		resetNavigationHistory();
	});

	it('starts at zero depth on direct entry and tracks forward pushes', () => {
		trackNavigation({ type: 'enter', path: '/voice' });
		expect(canGoBack()).toBe(false);
		expect(backDeltaTo('/home')).toBeNull();

		trackNavigation({ type: 'link', path: '/home' });
		expect(canGoBack()).toBe(true);
		expect(backDeltaTo('/voice')).toBe(-1);
	});

	it('moves the cursor on popstate and truncates forward entries on new push', () => {
		trackNavigation({ type: 'enter', path: '/home' });
		trackNavigation({ type: 'link', path: '/voice' });
		trackNavigation({ type: 'link', path: '/farm' });
		expect(backDeltaTo('/home')).toBe(-2);

		trackNavigation({ type: 'popstate', path: '/voice', delta: -1 });
		expect(canGoBack()).toBe(true);
		expect(backDeltaTo('/home')).toBe(-1);

		trackNavigation({ type: 'popstate', path: '/home', delta: -1 });
		expect(canGoBack()).toBe(false);

		trackNavigation({ type: 'popstate', path: '/voice', delta: 1 });
		expect(canGoBack()).toBe(true);

		trackNavigation({ type: 'link', path: '/design-system' });
		expect(backDeltaTo('/farm')).toBeNull();
		expect(backDeltaTo('/voice')).toBe(-1);
	});

	it('matches target by pathname ignoring query and trailing slash', () => {
		trackNavigation({ type: 'enter', path: '/home' });
		trackNavigation({ type: 'link', path: '/voice?q=abc' });
		trackNavigation({ type: 'link', path: '/profile/settings' });

		expect(backDeltaTo('/home?from=nav')).toBe(-2);
		expect(backDeltaTo('/voice/')).toBe(-1);
	});

	it('rebuilds the stack when a popstate lands outside tracked entries', () => {
		trackNavigation({ type: 'enter', path: '/home' });
		trackNavigation({ type: 'link', path: '/voice' });
		trackNavigation({ type: 'popstate', path: '/external', delta: -5 });

		expect(canGoBack()).toBe(false);
		expect(backDeltaTo('/home')).toBeNull();
	});
});
