/**
 * Public gateway for the auth feature.
 * External code imports only from this file, never from internal paths.
 */
export { default as LoginScreen } from './components/LoginScreen.svelte';
export { default as RegisterScreen } from './components/RegisterScreen.svelte';
export { authCopy } from './constants';
export { authRoutes } from './routes';
export {
	authState,
	hasPlanAccess,
	hasSession,
	initAuth,
	login,
	logout,
	refreshHousehold,
	refreshPlanAccess,
	register,
	restoreSession,
	revalidateSession,
	updatePreferences,
} from './store.svelte';
