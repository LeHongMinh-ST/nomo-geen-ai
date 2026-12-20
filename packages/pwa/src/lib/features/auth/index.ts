/**
 * Public gateway for the auth feature.
 * External code imports only from this file, never from internal paths.
 */
export { default as LoginScreen } from './components/login-screen.svelte';
export { default as MockLoginScreen } from './components/MockLoginScreen.svelte';
export { default as MockRegisterScreen } from './components/MockRegisterScreen.svelte';
export { default as RegisterScreen } from './components/register-screen.svelte';
export { authCopy } from './constants';
export { authRoutes } from './routes';
export {
	authState,
	hasSession,
	initAuth,
	login,
	logout,
	refreshHousehold,
	register,
	restoreSession,
	revalidateSession,
	updatePreferences,
} from './store.svelte';
