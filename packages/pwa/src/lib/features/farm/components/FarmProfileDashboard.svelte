<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { BottomNav, ErrorState, PageHeader, Skeleton, Toast } from '#lib/components';
	import { authState } from '#lib/features/auth';
	import type { VietGapUnit } from '#lib/features/safety';
	import {
		api,
		apiErrorMessage,
		type FarmProfileResponse,
		type FarmProfileSite,
		type FarmProfileUnit,
		type PatchFarmProfileRequest,
		type PatchFarmSiteRequest,
		type PatchProductionUnitRequest,
		toApiError,
	} from '#lib/kernel/api';
	import {
		fetchWithOfflineCache,
		offlineCacheKey,
		offlineCacheStatus,
	} from '#lib/query/offline-cache.svelte';
	import OfflineDataBanner from '#lib/query/offline-data-banner.svelte';
	import { page } from '$app/state';
	import { farmRoutes, productionProfileCopy } from '../constants';
	import CareProfileSection from './CareProfileSection.svelte';
	import GardenProfileSection from './GardenProfileSection.svelte';
	import HealthProfileSection from './HealthProfileSection.svelte';
	import PlanProfileSection from './PlanProfileSection.svelte';
	import ProfileEditSheet from './ProfileEditSheet.svelte';
	import SafetyProfileSection from './SafetyProfileSection.svelte';
	import SiteEditSheet from './SiteEditSheet.svelte';
	import UnitEditSheet from './UnitEditSheet.svelte';

	const copy = productionProfileCopy;
	const requestedUnitId = $derived(page.url.searchParams.get('unitId')?.trim() ?? '');
	const requestedAnchorId = $derived(page.url.hash.replace(/^#/, '').trim());
	let lastScrolledKey = '';
	const householdId = $derived(authState.session?.household.householdId ?? null);
	const profileCacheKey = $derived(offlineCacheKey(householdId, 'farmProfile'));
	const profileCache = $derived(offlineCacheStatus(profileCacheKey));
	let profile = $state<FarmProfileResponse | null>(null);
	let profileLoading = $state(true);
	let profileError = $state<string | null>(null);
	const linkedTaskId = $derived(page.url.searchParams.get('taskId')?.trim() || null);

	const unitNames = $derived.by(() => {
		const names = new Map<string, string>();
		for (const site of profile?.sites ?? []) {
			for (const unit of site.units ?? []) names.set(unit.id, unit.speciesLabel);
		}
		return names;
	});
	const vietGapUnits = $derived.by<VietGapUnit[]>(() => {
		const items: VietGapUnit[] = [];
		for (const site of profile?.sites ?? []) {
			for (const unit of site.units ?? []) {
				items.push({ id: unit.id, label: unit.speciesLabel, siteName: site.name });
			}
		}
		return items;
	});

	let editingProfile = $state(false);
	let editingUnit = $state<{ site: FarmProfileSite; unit: FarmProfileUnit } | null>(null);
	let unitOpen = $state(false);
	let editingSite = $state<FarmProfileSite | null>(null);
	let siteOpen = $state(false);
	let saving = $state(false);
	let staleMessage = $state<string | null>(null);
	let sheetError = $state<string | null>(null);
	let toastOpen = $state(false);
	let toastMessage = $state('');

	async function loadProfile(showLoading = true): Promise<void> {
		if (showLoading) profileLoading = true;
		profileError = null;
		try {
			profile = await fetchWithOfflineCache(householdId, 'farmProfile', () =>
				api.getFarmProfile(),
			);
		} catch (error) {
			profileError = apiErrorMessage(error);
		} finally {
			profileLoading = false;
		}
	}

	onMount(() => {
		void loadProfile();
	});

	async function scrollToRequestedAnchor(): Promise<void> {
		if (!profile || profileLoading) return;
		const targetId = requestedAnchorId || (requestedUnitId ? 'farm-health-heading' : '');
		if (!targetId) return;
		const key = `${page.url.pathname}${page.url.search}${page.url.hash}`;
		if (lastScrolledKey === key) return;
		await tick();
		const target = document.getElementById(targetId);
		if (!target) return;
		lastScrolledKey = key;
		if (typeof target.scrollIntoView === 'function') {
			target.scrollIntoView({ block: 'start' });
		}
	}

	$effect(() => {
		void scrollToRequestedAnchor();
	});

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	function openProfile(): void {
		staleMessage = null;
		sheetError = null;
		editingProfile = true;
	}

	function openUnit(site: FarmProfileSite, unit: FarmProfileUnit): void {
		sheetError = null;
		editingUnit = { site, unit };
		unitOpen = true;
	}

	function openSite(site: FarmProfileSite): void {
		sheetError = null;
		editingSite = site;
		siteOpen = true;
	}

	function handleConflict(error: unknown): boolean {
		const apiError = toApiError(error);
		if (apiError.status === 409 || apiError.code === 'PROFILE_VERSION_CONFLICT') {
			staleMessage = apiError.message;
			sheetError = null;
			return true;
		}
		return false;
	}

	async function saveProfile(patch: PatchFarmProfileRequest): Promise<void> {
		saving = true;
		staleMessage = null;
		sheetError = null;
		try {
			await api.patchFarmProfile(patch);
			await loadProfile(false);
			editingProfile = false;
			notify(copy.forms.saved);
		} catch (error) {
			if (!handleConflict(error)) sheetError = apiErrorMessage(error);
		} finally {
			saving = false;
		}
	}

	async function reloadProfile(): Promise<void> {
		staleMessage = null;
		sheetError = null;
		await loadProfile(false);
		editingProfile = false;
	}

	async function saveUnit(patch: PatchProductionUnitRequest): Promise<void> {
		if (!editingUnit) return;
		// Backend #24 chưa có version cho unit/site (DTO chặn field lạ vì forbidNonWhitelisted).
		saving = true;
		sheetError = null;
		try {
			await api.patchProductionUnit(editingUnit.unit.id, patch);
			await loadProfile(false);
			unitOpen = false;
			notify(copy.forms.saved);
		} catch (error) {
			sheetError = apiErrorMessage(error);
		} finally {
			saving = false;
		}
	}

	async function saveSite(patch: PatchFarmSiteRequest): Promise<void> {
		if (!editingSite) return;
		// Backend #24 chưa có version cho unit/site; chỉ hồ sơ vườn gửi profileVersion.
		saving = true;
		sheetError = null;
		try {
			await api.patchFarmSite(editingSite.id, patch);
			await loadProfile(false);
			siteOpen = false;
			notify(copy.forms.saved);
		} catch (error) {
			sheetError = apiErrorMessage(error);
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>{copy.metaTitle}</title>
	<meta name="description" content={copy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<PageHeader title={copy.title} backHref={farmRoutes.home} />
	<main class="flex flex-1 flex-col gap-4 px-4 pt-4 pb-[calc(140px+env(safe-area-inset-bottom,0px))]" aria-label={copy.title}>
		{#if profileCache?.fromCache && profile}
			<OfflineDataBanner
				label={productionProfileCopy.offlineCacheLabel}
				updatedAt={profileCache.updatedAt}
			/>
		{/if}
		{#if profileLoading && !profile}
			<div class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4" role="status">
				<Skeleton class="h-6 w-1/2" />
				<Skeleton class="h-4 w-3/4" />
				<Skeleton class="h-20 w-full rounded-block" />
				<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
			</div>
		{:else if profileError && !profile}
			<ErrorState
				title={copy.errorTitle}
				description={profileError || copy.errorDetail}
				actionLabel={'Thử lại'}
				onAction={() => void loadProfile()}
			/>
		{:else if profile}
			<GardenProfileSection farm={profile.farm} onEdit={openProfile} />
			<CareProfileSection
				sites={profile.sites}
				events={profile.care}
				onEditSite={openSite}
				onEditUnit={openUnit}
			/>
			<PlanProfileSection
				profilePlan={profile.plan}
				{unitNames}
				highlightTaskId={linkedTaskId}
			/>
			<HealthProfileSection health={profile.health} focusUnitId={requestedUnitId} />
			<SafetyProfileSection safety={profile.safety} {unitNames} units={vietGapUnits} />

			{#if profile.farm}
				<ProfileEditSheet
					bind:open={editingProfile}
					farm={profile.farm}
					{saving}
					{staleMessage}
					errorMessage={sheetError}
					onsubmit={saveProfile}
					onreload={reloadProfile}
				/>
			{/if}
			{#if editingUnit && unitOpen}
				<UnitEditSheet
					bind:open={unitOpen}
					unit={editingUnit.unit}
					{saving}
					errorMessage={sheetError}
					onsubmit={saveUnit}
				/>
			{/if}
			{#if editingSite && siteOpen}
				<SiteEditSheet
					bind:open={siteOpen}
					site={editingSite}
					{saving}
					errorMessage={sheetError}
					onsubmit={saveSite}
				/>
			{/if}
		{/if}
	</main>
	<BottomNav fixed />
	<Toast bind:open={toastOpen} message={toastMessage} />
</div>
