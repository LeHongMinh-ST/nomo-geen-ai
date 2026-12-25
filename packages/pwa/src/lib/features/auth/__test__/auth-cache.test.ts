import { beforeEach, describe, expect, it, vi } from 'vitest';
import { homeQueryKeys } from '#lib/features/home';
import { notificationsQueryKey } from '#lib/features/notifications';
import type * as KernelApi from '#lib/kernel/api';
import type {
	AuthResponse,
	HouseholdProfile,
	HouseholdResponse,
	NotificationsResponse,
} from '#lib/kernel/api';
import { queryClient } from '#lib/query/client';
import { authState, hasPlanAccess, login, logout } from '../store.svelte';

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

const householdA: HouseholdProfile = {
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
	goals: ['family_food'],
	sensitiveGroups: ['children'],
};

const householdB: HouseholdProfile = {
	householdId: 'hh-b',
	displayName: 'Hộ B',
	provinceCode: '48',
	communeCode: '20242',
	textScale: 'normal',
	voiceEnabled: true,
	notifyWeather: true,
	notifyDiagnosis: true,
	notifyCapture: true,
	reminderEnabled: true,
	quietHoursStart: null,
	quietHoursEnd: null,
	goals: ['market_sale'],
	sensitiveGroups: ['elderly'],
};

let serverHousehold = householdA;
let unauthorizedHandler: (() => void) | undefined;

function rawHousehold(household: HouseholdProfile): HouseholdResponse {
	return {
		household: {
			id: household.householdId,
			ownerAccountId: 'acc-1',
			displayName: household.displayName,
			provinceCode: household.provinceCode,
			communeCode: household.communeCode,
			textScale: household.textScale,
			voiceEnabled: household.voiceEnabled,
			notifyWeather: household.notifyWeather,
			notifyDiagnosis: household.notifyDiagnosis,
			notifyCapture: household.notifyCapture,
			reminderEnabled: household.reminderEnabled,
			quietHoursStart: household.quietHoursStart,
			quietHoursEnd: household.quietHoursEnd,
			goals: household.goals,
			sensitiveGroups: household.sensitiveGroups,
			status: 'ACTIVE',
			createdAt: '2026-12-17T00:00:00.000Z',
			updatedAt: '2026-12-17T00:00:00.000Z',
		},
		consents: [],
	};
}

function authResponse(household: HouseholdProfile): AuthResponse {
	return {
		accessToken: 'access-token',
		tokenType: 'Bearer',
		expiresIn: 900,
		account: {
			accountId: 'acc-1',
			loginIdentifier: 'household@nomogreen.local',
			role: 'FARMER',
			status: 'ACTIVE',
		},
		household,
	};
}

const notificationsFixture: NotificationsResponse = {
	items: [
		{
			notificationId: 'noti-a',
			category: 'WEATHER_ALERT',
			priority: 'HIGH',
			title: 'Cảnh báo hộ A',
			body: 'Chỉ thuộc hộ A.',
			payloadRefs: {},
			readAt: null,
			createdAt: '2026-12-17T01:00:00.000Z',
		},
	],
	unreadCount: 1,
};

function seedHouseholdACache(): void {
	queryClient.setQueryData(homeQueryKeys.household('hh-a'), rawHousehold(householdA));
	queryClient.setQueryData(homeQueryKeys.weather('hh-a'), { available: true });
	queryClient.setQueryData(notificationsQueryKey('hh-a'), notificationsFixture);
}

describe('auth session query cache isolation', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		serverHousehold = householdA;
		apiMock.setUnauthorizedHandler.mockImplementation((handler?: () => void) => {
			unauthorizedHandler = handler;
		});
		apiMock.login.mockImplementation(async ({ loginIdentifier }: { loginIdentifier: string }) => {
			serverHousehold = loginIdentifier === 'a@nomogreen.local' ? householdA : householdB;
			return authResponse(serverHousehold);
		});
		apiMock.getHousehold.mockImplementation(async () => rawHousehold(serverHousehold));
		apiMock.getBillingMe.mockResolvedValue({
			plan: null,
			subscription: null,
			paidThrough: null,
			usage: {},
			enforced: true,
			pending: null,
			lastDecision: null,
		});
		apiMock.logout.mockResolvedValue(undefined);
	});

	it('clears cached household A data on logout and on login as household B within staleTime', async () => {
		await login('a@nomogreen.local', 'MatKhau123');
		expect(authState.session?.household.householdId).toBe('hh-a');
		seedHouseholdACache();
		expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);

		await logout();
		expect(authState.session).toBeNull();
		expect(queryClient.getQueryCache().getAll()).toHaveLength(0);

		// Even if a stale entry survived, switching session must clear it and never expose A data to B.
		seedHouseholdACache();
		await login('b@nomogreen.local', 'MatKhau123');
		expect(authState.session?.household.householdId).toBe('hh-b');
		expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
		expect(queryClient.getQueryData(homeQueryKeys.household('hh-a'))).toBeUndefined();
		expect(queryClient.getQueryData(homeQueryKeys.weather('hh-a'))).toBeUndefined();
		expect(queryClient.getQueryData(notificationsQueryKey('hh-a'))).toBeUndefined();
		expect(homeQueryKeys.household('hh-a')).not.toEqual(homeQueryKeys.household('hh-b'));
		expect(notificationsQueryKey('hh-a')).not.toEqual(notificationsQueryKey('hh-b'));
	});

	it('sets plan access from the billing subscription on login', async () => {
		apiMock.getBillingMe.mockResolvedValueOnce({
			plan: null,
			subscription: { id: 'sub-1', startsOn: '2026-12-25', expiresOn: '2027-01-24' },
			paidThrough: '2027-01-24',
			usage: {},
			enforced: true,
			pending: null,
			lastDecision: null,
		});
		expect(hasPlanAccess()).toBe(false);
		await login('a@nomogreen.local', 'MatKhau123');
		expect(hasPlanAccess()).toBe(true);
		await logout();
		expect(hasPlanAccess()).toBe(false);
	});

	it('clears cached data when the API triggers the unauthenticated 401 handler', async () => {
		await login('a@nomogreen.local', 'MatKhau123');
		seedHouseholdACache();
		expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);

		expect(unauthorizedHandler).toBeTypeOf('function');
		unauthorizedHandler?.();
		expect(authState.session).toBeNull();
		expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
	});
});
