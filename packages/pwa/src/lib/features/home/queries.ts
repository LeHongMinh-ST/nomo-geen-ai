import { queryOptions } from '@tanstack/svelte-query';
import { api } from '#lib/kernel/api';
import { createOfflineCachedQueryFn } from '#lib/query/offline-cache.svelte';
export const homeQueryKeys = {
	household: (householdId: string | null) =>
		['household', householdId ?? 'anonymous', 'me'] as const,
	weather: (householdId: string | null) =>
		['weather', householdId ?? 'anonymous', 'current'] as const,
	careToday: (householdId: string | null) => ['care', householdId ?? 'anonymous', 'today'] as const,
};

/** Home profile query: display name + province/commune codes from GET /households/me. */
export function householdQueryOptions(householdId: string | null) {
	return queryOptions({
		queryKey: homeQueryKeys.household(householdId),
		queryFn: createOfflineCachedQueryFn(householdId, 'household', () => api.getHousehold()),
		networkMode: 'always',
		refetchOnReconnect: 'always',
	});
}

/** GET /weather/current without location args → backend uses household location. */
export function weatherQueryOptions(householdId: string | null) {
	return queryOptions({
		queryKey: homeQueryKeys.weather(householdId),
		queryFn: createOfflineCachedQueryFn(householdId, 'weather', () => api.currentWeather()),
		networkMode: 'always',
		refetchOnReconnect: 'always',
		// Snapshot backend expires after WEATHER_REFRESH_MINUTES=60; refresh once an hour.
		refetchInterval: 60 * 60 * 1000,
	});
}

/** GET /care/today with Vietnam-date buckets computed by the backend. */
export function careTodayQueryOptions(householdId: string | null) {
	return queryOptions({
		queryKey: homeQueryKeys.careToday(householdId),
		queryFn: createOfflineCachedQueryFn(householdId, 'careToday', () => api.getCareToday()),
		networkMode: 'always',
		// HomeCareSection refreshes once after the offline care queue drains.
		refetchOnReconnect: false,
	});
}
