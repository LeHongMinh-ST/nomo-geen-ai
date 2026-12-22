/**
 * Public gateway for the onboarding feature (splash + intro slides).
 * External code imports only from this file, never from internal paths.
 */

export { default as CropDetailForm } from './components/CropDetailForm.svelte';
export { default as GoalSelector } from './components/GoalSelector.svelte';
export { default as HerdDetailForm } from './components/HerdDetailForm.svelte';
export { default as LocationPicker } from './components/LocationPicker.svelte';
export { default as OnboardingCarousel } from './components/OnboardingCarousel.svelte';
export { default as OnboardingCompleteCard } from './components/OnboardingCompleteCard.svelte';
export { default as OnboardingScreen } from './components/onboarding-screen.svelte';
export { default as PhoneLoginForm } from './components/PhoneLoginForm.svelte';
export { default as PondDetailForm } from './components/PondDetailForm.svelte';
export { default as ProductionDetailForm } from './components/ProductionDetailForm.svelte';
export { default as ProductionTypeSelector } from './components/ProductionTypeSelector.svelte';
export { default as SensitiveGroupSelector } from './components/SensitiveGroupSelector.svelte';
export { default as SpeciesPicker } from './components/SpeciesPicker.svelte';
export { default as StartChoiceCard } from './components/StartChoiceCard.svelte';
export * from './constants';
export { formatCoordinate, roundCoordinate } from './geo';
export { hasSeenOnboarding, markOnboardingSeen } from './seen';
export type {
	CompleteSummaryItem,
	CompleteTaskItem,
	CropDetailValue,
	DetailErrors,
	GpsState,
	HerdDetailValue,
	OnboardingCarouselSlide,
	PondDetailValue,
	ProductionDomain,
	ProductionTypeOption,
	ProductionUnitDraft,
	SpeciesOption,
	StartChoiceValue,
} from './types';
