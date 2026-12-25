import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as KernelApi from '#lib/kernel/api';
import { ApiError } from '#lib/kernel/api';
import { authState, restoreSession } from '../store.svelte';

const apiMock = vi.hoisted(() => ({
	login: vi.fn(),
	register: vi.fn(),
	logout: vi.fn(),
	getHousehold: vi.fn(),
	getBillingMe: vi.fn(),
	refresh: vi.fn(),
	me: vi.fn(),
	updatePreferences: vi.fn(),
	setUnauthorizedHandler: vi.fn(),
}));

vi.mock('#lib/kernel/api', async (importOriginal) => {
	const actual = await importOriginal<typeof KernelApi>();
	return { ...actual, api: apiMock };
});

const legacyHousehold = {
	householdId: 'hh-a',
	displayName: 'Hộ A',
	provinceCode: '01',
	communeCode: '00004',
	textScale: 'normal',
	voiceEnabled: true,
	notifyWeather: true,
	notifyDiagnosis: true,
	notifyCapture: true,
	reminderEnabled: true,
	quietHoursStart: null,
	quietHoursEnd: null,
};

const account = {
	accountId: 'acc-1',
	loginIdentifier: 'a@nomogreen.local',
	role: 'FARMER',
	status: 'ACTIVE',
};

describe('auth session restore', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		window.localStorage.clear();
		authState.session = null;
		authState.planActive = false;
		apiMock.getBillingMe.mockResolvedValue({
			plan: null,
			subscription: null,
			paidThrough: null,
			usage: {},
			enforced: true,
			pending: null,
			lastDecision: null,
		});
		apiMock.refresh.mockRejectedValue(new Error('offline'));
	});

	it('normalizes legacy cached sessions missing goals/sensitiveGroups', async () => {
		window.localStorage.setItem(
			'nomogreen.session-profile',
			JSON.stringify({ account, household: legacyHousehold }),
		);

		await restoreSession();

		expect(authState.session?.household).toMatchObject({
			householdId: 'hh-a',
			goals: [],
			sensitiveGroups: [],
		});
	});

	it('keeps the cached session when refresh is blocked by CSRF or transient failure', async () => {
		window.localStorage.setItem(
			'nomogreen.session-profile',
			JSON.stringify({ account, household: legacyHousehold }),
		);
		apiMock.refresh.mockRejectedValueOnce(
			new ApiError('CSRF_TOKEN_MISSING', 'Thiếu mã CSRF.', 403),
		);

		await restoreSession();

		expect(authState.session?.household.householdId).toBe('hh-a');
		expect(window.localStorage.getItem('nomogreen.session-profile')).toContain('hh-a');
	});

	it('clears cached enum lists that fail canonical validation', async () => {
		window.localStorage.setItem(
			'nomogreen.session-profile',
			JSON.stringify({
				account,
				household: {
					...legacyHousehold,
					goals: ['Market_Sale', 'family_food', 'organic'],
					sensitiveGroups: 'children',
				},
			}),
		);

		await restoreSession();

		expect(authState.session?.household).toMatchObject({
			goals: [],
			sensitiveGroups: [],
		});
	});
});
