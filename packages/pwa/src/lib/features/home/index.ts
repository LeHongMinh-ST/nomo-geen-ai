/**
 * Public gateway for the home feature.
 * External code imports only from this file, never from internal paths.
 */
export { default as HistoryScreen } from './components/HistoryScreen.svelte';
export { default as HomeScreen } from './components/HomeScreen.svelte';
export { default as WeatherScreen } from './components/WeatherScreen.svelte';
export * from './constants';
export * from './model';
export {
	careTodayQueryOptions,
	homeQueryKeys,
	householdQueryOptions,
	type WeatherQueryLocation,
	weatherPositionQueryOptions,
	weatherQueryOptions,
} from './queries';
export {
	getScanField,
	isScanField,
	parseScanField,
	type ScanField,
	setScanField,
} from './scan-mode.svelte';
export {
	CACHED_WEATHER_POSITION_MAX_AGE_MS,
	currentWeatherPosition,
	readCachedWeatherPosition,
	roundWeatherCoordinate,
	WEATHER_POSITION_DECIMALS,
	WEATHER_POSITION_STALE_MS,
	type WeatherGeoFailure,
	type WeatherPosition,
	type WeatherPositionSource,
	type WeatherPositionState,
} from './weather-location';
