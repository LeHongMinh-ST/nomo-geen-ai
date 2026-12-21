/**
 * Public gateway for the home feature.
 * External code imports only from this file, never from internal paths.
 */
export { default as HomeAiEntry } from './components/HomeAiEntry.svelte';
export { default as HomeCareSection } from './components/HomeCareSection.svelte';
export { default as HomeDashboard } from './components/HomeDashboard.svelte';
export { default as HomeScreen } from './components/HomeScreen.svelte';
export { default as HomeWeatherSection } from './components/HomeWeatherSection.svelte';
export { default as WeatherScreen } from './components/WeatherScreen.svelte';
export * from './constants';
export * from './model';
export {
	careTodayQueryOptions,
	homeQueryKeys,
	householdQueryOptions,
	weatherQueryOptions,
} from './queries';
export {
	getScanField,
	isScanField,
	parseScanField,
	type ScanField,
	setScanField,
} from './scan-mode.svelte';
