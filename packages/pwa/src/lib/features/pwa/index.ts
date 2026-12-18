/**
 * Public gateway for the PWA/offline feature components (nhóm 6).
 * External code imports only from this file, never from internal paths.
 */

export { VoiceMicFab } from '#lib/features/capture';
export { default as ContextBanner } from './components/ContextBanner.svelte';
export { default as InstallAppCard } from './components/InstallAppCard.svelte';
export { default as InstallAppSheet } from './components/InstallAppSheet.svelte';
export { default as OfflineBanner } from './components/OfflineBanner.svelte';
export { default as PwaOfflineShell } from './components/PwaOfflineShell.svelte';
export { default as SyncQueueSheet } from './components/SyncQueueSheet.svelte';
export { default as UpdateAvailableBanner } from './components/UpdateAvailableBanner.svelte';
export { pwaComponentsCopy } from './constants';
export type { SyncEntryKind, SyncEntryStatus, SyncQueueEntry } from './types';
