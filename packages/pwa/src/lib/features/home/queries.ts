import { queryOptions } from '@tanstack/svelte-query';
import { api } from '#lib/kernel/api';
import { type NewsFilter, newsFilterCategories } from './constants';

export const homeQueryKeys = {
	household: ['household', 'me'] as const,
	weather: ['weather', 'current'] as const,
	newsList: (filter: NewsFilter, regionCode: string | null) =>
		['news', 'list', filter, regionCode] as const,
	newsDetail: (slug: string) => ['news', 'detail', slug] as const,
};

/** Home profile query: display name + province/commune codes from GET /households/me. */
export function householdQueryOptions() {
	return queryOptions({
		queryKey: homeQueryKeys.household,
		queryFn: () => api.getHousehold(),
	});
}

/** GET /weather/current without location args → backend uses household location. */
export function weatherQueryOptions() {
	return queryOptions({
		queryKey: homeQueryKeys.weather,
		queryFn: () => api.currentWeather(),
	});
}

/** GET /news with category/region prioritisation from the active filter. */
export function newsQueryOptions(filter: NewsFilter, regionCode?: string | null) {
	const normalizedRegion = regionCode ?? null;
	return queryOptions({
		queryKey: homeQueryKeys.newsList(filter, normalizedRegion),
		queryFn: () =>
			api.listNews({
				category: newsFilterCategories[filter],
				...(normalizedRegion ? { regionCode: normalizedRegion } : {}),
				limit: 20,
			}),
	});
}

/** GET /news/:slug for the detail sheet; disabled until a slug is selected. */
export function newsDetailQueryOptions(slug: string) {
	return queryOptions({
		queryKey: homeQueryKeys.newsDetail(slug),
		queryFn: () => api.getNews(slug),
		enabled: slug.length > 0,
	});
}
