/**
 * Persist whether this device has already left the intro onboarding.
 * Guarded because storage can be unavailable (private mode / quota).
 */
const ONBOARDING_SEEN_KEY = 'nomogreen-onboarding-v1';

export function hasSeenOnboarding(): boolean {
	if (typeof localStorage === 'undefined') return false;
	try {
		return localStorage.getItem(ONBOARDING_SEEN_KEY) === '1';
	} catch {
		return false;
	}
}

export function markOnboardingSeen(): void {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(ONBOARDING_SEEN_KEY, '1');
	} catch {
		// Storage blocked: onboarding can show again, app still works.
	}
}
