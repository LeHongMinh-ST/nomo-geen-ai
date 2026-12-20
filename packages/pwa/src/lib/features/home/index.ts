/**
 * Public gateway for the home feature.
 * External code imports only from this file, never from internal paths.
 */
export { default as HomeScreen } from './components/home-screen.svelte';
export { default as MockHistoryScreen } from './components/MockHistoryScreen.svelte';
export { default as MockHomeScreen } from './components/MockHomeScreen.svelte';
export { default as MockWeatherScreen } from './components/MockWeatherScreen.svelte';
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
