import { queryOptions } from '@tanstack/svelte-query';
import { api, type WeatherCurrentQuery } from '#lib/kernel/api';
import { createOfflineCachedQueryFn } from '#lib/query/offline-cache.svelte';
import {
	currentWeatherPosition,
	fetchPlaceName,
	readCachedPlaceName,
	readCachedWeatherPosition,
	WEATHER_POSITION_STALE_MS,
	type WeatherPosition,
	type WeatherPositionState,
} from './weather-location';

export interface WeatherQueryLocation {
	latitude?: number;
	longitude?: number;
	provinceCode?: string;
	communeCode?: string;
}

export interface WeatherLocationHousehold {
	provinceCode: string;
	communeCode: string;
}

/**
 * Location for the weather query, available immediately: the GPS point when
 * known, otherwise the declared household location. GPS may update later and
 * the query key follows it.
 */
export function weatherQueryLocation(
	household: WeatherLocationHousehold | null | undefined,
	positionState: WeatherPositionState | null | undefined,
): WeatherQueryLocation | null {
	const position = positionState?.position ?? null;
	if (position) {
		return {
			...position,
			...(household
				? { provinceCode: household.provinceCode, communeCode: household.communeCode }
				: {}),
		};
	}
	if (household) {
		return { provinceCode: household.provinceCode, communeCode: household.communeCode };
	}
	return null;
}

const WEATHER_STALE_MS = 15 * 60_000;

function weatherLocationSegment(location: WeatherQueryLocation | null): string {
	if (!location) return 'default';
	if (typeof location.latitude === 'number' && typeof location.longitude === 'number') {
		return `gps:${location.latitude.toFixed(2)}:${location.longitude.toFixed(2)}`;
	}
	if (location.provinceCode && location.communeCode) {
		return `region:${location.provinceCode.toUpperCase()}:${location.communeCode.toUpperCase()}`;
	}
	return 'default';
}

export const homeQueryKeys = {
	household: (householdId: string | null) =>
		['household', householdId ?? 'anonymous', 'me'] as const,
	weatherPosition: () => ['weather', 'position'] as const,
	weather: (householdId: string | null, location: WeatherQueryLocation | null = null) =>
		['weather', householdId ?? 'anonymous', 'current', weatherLocationSegment(location)] as const,
	careToday: (householdId: string | null) => ['care', householdId ?? 'anonymous', 'today'] as const,
};

/**
 * Device position query: the last saved position is available immediately
 * (so a reload shows cached weather without asking the browser again); GPS
 * refreshes after ten minutes or when the cached point expires.
 */
export function weatherPositionQueryOptions() {
	const cachedWeatherPosition = readCachedWeatherPosition();
	return queryOptions({
		queryKey: homeQueryKeys.weatherPosition(),
		queryFn: () => currentWeatherPosition(),
		...(cachedWeatherPosition
			? {
					initialData: {
						position: cachedWeatherPosition.position,
						source: 'cached' as const,
						failure: null,
					},
					initialDataUpdatedAt: cachedWeatherPosition.savedAt,
				}
			: {}),
		staleTime: WEATHER_POSITION_STALE_MS,
		gcTime: 30 * 60_000,
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});
}

/** Name of the ward at the device position; the coordinates stay on screen until it arrives. */
export function placeNameQueryOptions(position: WeatherPosition | null | undefined) {
	return queryOptions({
		queryKey: [
			'weather',
			'place',
			position?.latitude ?? null,
			position?.longitude ?? null,
		] as const,
		queryFn: ({ signal }) => (position ? fetchPlaceName(position, signal) : null),
		initialData: () => (position ? (readCachedPlaceName(position) ?? undefined) : undefined),
		enabled: Boolean(position),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 30 * 60_000,
		retry: 1,
	});
}

/** Home profile query: display name + province/commune codes from GET /households/me. */
export function householdQueryOptions(householdId: string | null) {
	return queryOptions({
		queryKey: homeQueryKeys.household(householdId),
		queryFn: createOfflineCachedQueryFn(householdId, 'household', () => api.getHousehold()),
		networkMode: 'always',
		refetchOnReconnect: 'always',
		staleTime: 24 * 60 * 60_000,
	});
}

/**
 * GET /weather/current at the device position when available, otherwise the
 * declared household location. Both Home and /weather share this keyed cache.
 */
export function weatherQueryOptions(
	householdId: string | null,
	location: WeatherQueryLocation | null = null,
	enabled = true,
) {
	const query: WeatherCurrentQuery | undefined = location
		? {
				...(typeof location.latitude === 'number' && typeof location.longitude === 'number'
					? { latitude: location.latitude, longitude: location.longitude }
					: {}),
				...(location.provinceCode && location.communeCode
					? {
							provinceCode: location.provinceCode,
							communeCode: location.communeCode,
						}
					: {}),
			}
		: undefined;
	const segment = weatherLocationSegment(location);
	return queryOptions({
		queryKey: homeQueryKeys.weather(householdId, location),
		queryFn: createOfflineCachedQueryFn(
			householdId,
			'weather',
			() => api.currentWeather(query),
			segment,
			// An unavailable response must not hide a later successful refresh for 15 minutes.
			{ isUsable: (response) => response.available },
		),
		enabled,
		networkMode: 'always',
		refetchOnReconnect: 'always',
		// Forecast snapshots change hourly; keep a 15-minute fresh cache across screens/reloads.
		staleTime: WEATHER_STALE_MS,
		refetchInterval: 60 * 60 * 1000,
	});
}

/** GET /care/today with Vietnam-date buckets computed by the backend. */
export function careTodayQueryOptions(householdId: string | null) {
	return queryOptions({
		queryKey: homeQueryKeys.careToday(householdId),
		queryFn: createOfflineCachedQueryFn(householdId, 'careToday', () => api.getCareToday()),
		networkMode: 'always',
		refetchOnReconnect: 'always',
		staleTime: 60_000,
	});
}
