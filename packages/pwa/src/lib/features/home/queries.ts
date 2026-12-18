import { queryOptions } from '@tanstack/svelte-query';
import { api } from '#lib/kernel/api';
import { createOfflineCachedQueryFn } from '#lib/query/offline-cache.svelte';
import { type NewsFilter, newsFilterCategories } from './constants';

export const homeQueryKeys = {
	household: (householdId: string | null) =>
		['household', householdId ?? 'anonymous', 'me'] as const,
	weather: (householdId: string | null) =>
		['weather', householdId ?? 'anonymous', 'current'] as const,
	newsList: (householdId: string | null, filter: NewsFilter, regionCode: string | null) =>
		['news', householdId ?? 'anonymous', 'list', filter, regionCode] as const,
	newsDetail: (householdId: string | null, slug: string) =>
		['news', householdId ?? 'anonymous', 'detail', slug] as const,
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
	});
}

/** GET /news with category/region prioritisation from the active filter. */
export function newsQueryOptions(
	householdId: string | null,
	filter: NewsFilter,
	regionCode?: string | null,
) {
	const normalizedRegion = regionCode ?? null;
	return queryOptions({
		queryKey: homeQueryKeys.newsList(householdId, filter, normalizedRegion),
		queryFn: () =>
			api.listNews({
				category: newsFilterCategories[filter],
				...(normalizedRegion ? { regionCode: normalizedRegion } : {}),
				limit: 20,
			}),
	});
}

/** GET /news/:slug for the detail sheet; disabled until a slug is selected. */
export function newsDetailQueryOptions(householdId: string | null, slug: string) {
	return queryOptions({
		queryKey: homeQueryKeys.newsDetail(householdId, slug),
		queryFn: () => api.getNews(slug),
		enabled: slug.length > 0,
	});
}

/** GET /care/today with Vietnam-date buckets computed by the backend. */
export function careTodayQueryOptions(householdId: string | null) {
	return queryOptions({
		queryKey: homeQueryKeys.careToday(householdId),
		queryFn: createOfflineCachedQueryFn(householdId, 'careToday', () => api.getCareToday()),
		networkMode: 'always',
		refetchOnReconnect: 'always',
	});
}
