/**
 * Public gateway for the voice feature.
 * External code imports only from this file, never from internal paths.
 */
export { default as SetupDoneScreen } from './components/setup-done-screen.svelte';
export { default as VoiceLogScreen } from './components/voice-log-lazy.svelte';
export { default as VoiceSetupScreen } from './components/voice-setup-screen.svelte';
export { default as VoiceWaveform } from './components/voice-waveform.svelte';
export * from './constants';
export * from './setup-profile';
export * from './types';
