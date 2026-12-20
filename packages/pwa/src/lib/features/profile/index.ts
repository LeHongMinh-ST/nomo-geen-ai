/**
 * Public gateway for the personal area feature.
 * External code imports only from this file, never from internal paths.
 */

export { default as HouseholdMemberList } from './components/HouseholdMemberList.svelte';
export { default as MemberForm } from './components/MemberForm.svelte';
export { default as MockProfileScreen } from './components/MockProfileScreen.svelte';
export { default as NotificationSettings } from './components/NotificationSettings.svelte';
export { default as PrivacyDataSection } from './components/PrivacyDataSection.svelte';
export { default as ProfileHeader } from './components/ProfileHeader.svelte';
export { default as PersonalInfoScreen } from './components/personal-info-screen.svelte';
export { default as ProfileScreen } from './components/profile-screen.svelte';
export { default as SettingsScreen } from './components/settings-screen.svelte';
export { default as SupportScreen } from './components/support-screen.svelte';
export { default as TextScaleSetting } from './components/TextScaleSetting.svelte';
export * from './constants';
export type {
	HouseholdMember,
	HouseholdRole,
	MemberFormValue,
	NotificationPreferences,
} from './types';
