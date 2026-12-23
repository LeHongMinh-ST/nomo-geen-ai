<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import {
		BottomSheet,
		Button,
		ConfirmDialog,
		ErrorState,
		Icon,
		PrimaryBottomNav,
		Skeleton,
		Toast,
	} from '#lib/components';
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import StatusEdge from '#lib/components/StatusEdge.svelte';
	import { authState, logout } from '#lib/features/auth';
	import { resolveLocationLabel } from '#lib/features/home';
	import { HarvestForm, type HarvestFormValue, type VietGapUnit } from '#lib/features/safety';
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
	import { setNextRouteDirection } from '#lib/kernel/navigation/route-transitions';
	import { fetchWithOfflineCache } from '#lib/query/offline-cache.svelte';
	import { newUuid } from '#lib/utils/uuid';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { productionProfileCopy } from '../constants';
	import {
		activeUnitsOf,
		eventsOfSite,
		type FarmView,
		farmViewOf,
		pickSite,
	} from '../overview-model';
	import { vietnamNowInput } from '../profile-model';
	import type { TodayTask } from '../types';
	import AccountLinks from './AccountLinks.svelte';
	import CareProfileSection from './CareProfileSection.svelte';
	import GardenOverview from './GardenOverview.svelte';
	import GardenProfileSection from './GardenProfileSection.svelte';
	import GardenScene from './GardenScene.svelte';
	import HarvestProfileSection from './HarvestProfileSection.svelte';
	import HealthProfileSection from './HealthProfileSection.svelte';
	import PlanProfileSection from './PlanProfileSection.svelte';
	import ProfileEditSheet from './ProfileEditSheet.svelte';
	import ProfileScreenHeader from './ProfileScreenHeader.svelte';
	import SafetyProfileSection from './SafetyProfileSection.svelte';
	import SiteChips from './SiteChips.svelte';
	import SiteEditSheet from './SiteEditSheet.svelte';
	import UnitEditSheet from './UnitEditSheet.svelte';

	const copy = productionProfileCopy;
	const overview = copy.overview;
	const view = $derived(farmViewOf(page.url));
	const requestedUnitId = $derived(page.url.searchParams.get('unitId')?.trim() ?? '');
	const householdId = $derived(authState.session?.household.householdId ?? null);
	let profile = $state<FarmProfileResponse | null>(null);
	let profileLoading = $state(true);
	let profileError = $state<string | null>(null);
	const linkedTaskId = $derived(page.url.searchParams.get('taskId')?.trim() || null);

	const household = $derived(authState.session?.household ?? null);
	const userName = $derived(household?.displayName?.trim() || overview.unknownUser);
	const locationLabel = $derived.by(() => {
		if (profile?.farm?.location) {
			return resolveLocationLabel(
				profile.farm.location.provinceCode,
				profile.farm.location.communeCode,
			);
		}
		if (household) return resolveLocationLabel(household.provinceCode, household.communeCode);
		return overview.unknownLocation;
	});
	// A choice made here wins over the place named in the address.
	let chosenSiteId = $state(untrack(() => page.url.searchParams.get('siteId')));
	let chosenUnitId = $state<string | null>(null);
	const site = $derived(
		profile
			? pickSite(profile, { siteId: chosenSiteId, unitId: requestedUnitId, taskId: linkedTaskId })
			: null,
	);
	const unit = $derived.by(() => {
		const units = activeUnitsOf(site);
		const nextUnitId = profile?.plan.tasks.find((task) =>
			units.some((item) => item.id === task.unitId),
		)?.unitId;
		return (
			units.find((item) => item.id === (chosenUnitId ?? requestedUnitId)) ??
			units.find((item) => item.id === nextUnitId) ??
			units[0] ??
			null
		);
	});
	const siteUnitIds = $derived(new Set((site?.units ?? []).map((item) => item.id)));
	/** Only what belongs to the place on screen, so a detail screen stays short. */
	const ofSite = <T extends { unitId: string }>(items: T[] | undefined): T[] =>
		(items ?? []).filter((item) => !site || siteUnitIds.has(item.unitId));

	const unitNames = $derived.by(() => {
		const names = new Map<string, string>();
		for (const site of profile?.sites ?? []) {
			for (const unit of site.units ?? []) names.set(unit.id, unit.speciesLabel);
		}
		return names;
	});
	const vietGapUnits = $derived<VietGapUnit[]>(
		site
			? (site.units ?? []).map((item) => ({
					id: item.id,
					label: item.speciesLabel,
					siteName: site.name,
				}))
			: [],
	);

	const activeUnits = $derived(
		activeUnitsOf(site).map((item) => ({
			id: item.id,
			label: `${item.speciesLabel} · ${site?.name}`,
		})),
	);

	let harvestOpen = $state(false);
	let harvestPickerOpen = $state(false);
	let harvestUnitId = $state('');
	let harvestId = $state('');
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
	let confirmLogout = $state(false);
	let taskToComplete = $state<TodayTask | null>(null);
	let confirmTask = $state(false);
	let completingTask = $state(false);

	const cardShadow =
		'0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)';
	async function loadProfile(showLoading = true, force = false): Promise<void> {
		if (showLoading) profileLoading = true;
		profileError = null;
		try {
			profile = await fetchWithOfflineCache(
				householdId,
				'farmProfile',
				() => api.getFarmProfile(),
				{ preferFresh: !force },
			);
		} catch (error) {
			profileError = apiErrorMessage(error);
		} finally {
			profileLoading = false;
		}
	}

	async function refresh(): Promise<void> {
		await loadProfile(false, true);
		if (!profileError) return;
		toastMessage = profileError;
		toastOpen = true;
	}

	onMount(() => {
		void loadProfile();
	});

	function openView(next: FarmView): void {
		const query = new URLSearchParams({ view: next });
		if (site) query.set('siteId', site.id);
		void goto(`/farm?${query}`, { state: { fromGarden: true } });
	}

	function closeView(): void {
		// Opened from the garden: go back to it. Opened by a link: put it in place of the link.
		if (page.state?.fromGarden) history.back();
		else {
			setNextRouteDirection('back');
			void goto('/farm', { replaceState: true });
		}
	}

	function selectSite(next: FarmProfileSite): void {
		chosenSiteId = next.id;
		chosenUnitId = null;
	}

	function requestComplete(task: TodayTask): void {
		// A harvest is more than a tick: it has an amount and a quality.
		if (task.action === 'harvest' && task.unitId) {
			openHarvest(task.unitId);
			return;
		}
		taskToComplete = task;
		confirmTask = true;
	}

	function notify(message: string): void {
		toastMessage = message;
		toastOpen = true;
	}

	async function handleLogout(): Promise<void> {
		try {
			await logout();
			confirmLogout = false;
			await goto('/login', { replaceState: true });
		} catch {
			confirmLogout = false;
			notify(copy.errorTitle);
		}
	}

	function askAssistant(prompt: string): void {
		void goto(`/voice?q=${encodeURIComponent(prompt)}`);
	}

	/** Without a farm there is nothing to edit yet, so start declaring one by voice. */
	function openProfile(): void {
		if (!profile?.farm) {
			askAssistant(copy.garden.declare);
			return;
		}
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
			await loadProfile(false, true);
			editingProfile = false;
			notify(copy.forms.saved);
		} catch (error) {
			if (!handleConflict(error)) sheetError = apiErrorMessage(error);
		} finally {
			saving = false;
		}
	}

	async function completeTask(): Promise<void> {
		const task = taskToComplete;
		confirmTask = false;
		if (!task || completingTask) return;
		completingTask = true;
		try {
			await api.completeCareTask(task.id);
			await loadProfile(false, true);
			notify(copy.plan.completed);
		} catch (error) {
			notify(apiErrorMessage(error));
		} finally {
			completingTask = false;
		}
	}

	function openHarvest(unitId: string): void {
		sheetError = null;
		harvestUnitId = unitId;
		// One id per form: sending it again after a lost reply is not a second harvest.
		harvestId = newUuid();
		harvestOpen = true;
	}

	function startHarvest(): void {
		const [only] = activeUnits;
		if (!only) notify(copy.harvest.noUnits);
		else if (activeUnits.length === 1) openHarvest(only.id);
		else harvestPickerOpen = true;
	}

	async function saveHarvest(value: HarvestFormValue): Promise<void> {
		if (saving) return;
		saving = true;
		sheetError = null;
		try {
			const result = await api.recordHarvest({
				id: harvestId,
				unitId: harvestUnitId,
				harvestedAt: `${value.harvestedAt}:00+07:00`,
				...(value.quantity ? { quantity: value.quantity, quantityUnit: value.unit } : {}),
				...(value.quality ? { quality: value.quality } : {}),
				...(value.purpose ? { purpose: value.purpose } : {}),
				...(value.finished ? { finished: true } : {}),
				...(value.note ? { note: value.note } : {}),
			});
			await loadProfile(false, true);
			harvestOpen = false;
			notify(
				result.safety?.status === 'WITHIN_WITHHOLD' ? copy.harvest.savedEarly : copy.harvest.saved,
			);
		} catch (error) {
			sheetError = apiErrorMessage(error);
		} finally {
			saving = false;
		}
	}

	async function reloadProfile(): Promise<void> {
		staleMessage = null;
		sheetError = null;
		await loadProfile(false, true);
		editingProfile = false;
	}

	async function saveUnit(patch: PatchProductionUnitRequest): Promise<void> {
		if (!editingUnit) return;
		// Backend #24 chưa có version cho unit/site (DTO chặn field lạ vì forbidNonWhitelisted).
		saving = true;
		sheetError = null;
		try {
			await api.patchProductionUnit(editingUnit.unit.id, patch);
			await loadProfile(false, true);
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
			await loadProfile(false, true);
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

{#snippet pill(label: string, icon: 'giong-noi' | 'plus' | 'gop-y', onclick: () => void, ariaLabel = label)}
	<button
		type="button"
		class="ng-btn"
		aria-label={ariaLabel}
		{onclick}
		style="min-height: 44px; padding: 0 14px; border-radius: 999px; background: #E9F6EC; color: #1B7A34; font-size: 15px; font-weight: 500; white-space: nowrap; flex-shrink: 0; display: flex; align-items: center; gap: 6px"
	>
		<Icon name={icon} size={17} strokeWidth={2} />{label}
	</button>
{/snippet}

<div
	class="ng-frame"
	style="height: auto; min-height: 100dvh; overflow: visible; background: {view ? '#F6F9F7' : '#FFFFFF'};"
>
	<!-- The sky where GardenScene is cropped: the header is taller once there is a site. -->
	<StatusEdge color={view ? '#F6F9F7' : !profile ? '#FFFFFF' : site ? '#CFE9F5' : '#D3EBF5'} />
	<main
		style="position: relative; min-height: 100dvh; padding-bottom: {view
			? 'calc(24px + env(safe-area-inset-bottom, 0px))'
			: 'calc(140px + env(safe-area-inset-bottom, 0px))'}; box-sizing: border-box"
		aria-label={copy.title}
	>
		<PullToRefresh onRefresh={refresh} />
		{#if view}
			<ProfileScreenHeader title={copy.main.viewTitles[view]} onBack={closeView}>
				{#if profile && view === 'garden'}
					{@render pill(
						profile.farm ? copy.overview.editAction : copy.garden.declareAction,
						profile.farm ? 'gop-y' : 'giong-noi',
						openProfile,
						profile.farm ? copy.garden.edit : copy.garden.declare
					)}
				{:else if profile && view === 'care'}
					{@render pill('Ghi thêm', 'giong-noi', () => void goto('/voice'), 'Ghi thêm nhật ký chăm sóc')}
				{/if}
			</ProfileScreenHeader>
		{:else}
			<h1 class="sr-only">{copy.title}</h1>
		{/if}

		{#if profile}
			{#if !view}
				<GardenOverview
					{profile}
					{site}
					{unit}
					{userName}
					{locationLabel}
					busy={completingTask}
					onSelectSite={selectSite}
					onSelectUnit={(next) => (chosenUnitId = next.id)}
					onOpen={openView}
					onCompleteTask={requestComplete}
					onMakePlan={() =>
						unit &&
						site &&
						void goto(
							`/voice?q=${encodeURIComponent(copy.growth.makePlanPrompt(unit.speciesLabel, site.name))}&unitId=${encodeURIComponent(unit.id)}`
						)}
					onDeclareGarden={openProfile}
				/>
			{:else}
				{#if view !== 'health' && profile.sites.length > (view === 'garden' ? 0 : 1)}
					<SiteChips sites={profile.sites} selectedId={site?.id ?? null} onSelect={selectSite} />
				{/if}
				{#if view === 'garden'}
					<GardenProfileSection
						farm={profile.farm}
						sites={profile.sites}
						siteId={site?.id}
						areaSummary={profile.areaSummary}
						onEditSite={openSite}
						onEditUnit={openUnit}
					/>
				{:else if view === 'care'}
					{#key site?.id}
						<CareProfileSection sites={profile.sites} events={eventsOfSite(profile.care, site)} />
					{/key}
				{:else if view === 'plan'}
					{#key site?.id}
						<PlanProfileSection
							profilePlan={{
								...profile.plan,
								tasks: ofSite(profile.plan.tasks),
								activePlans: ofSite(
									profile.plan.activePlans ??
										(profile.plan.activePlan ? [profile.plan.activePlan] : [])
								)
							}}
							growth={ofSite(profile.growth)}
							{unitNames}
							highlightTaskId={linkedTaskId}
							completing={completingTask}
							onCompleteTask={requestComplete}
						/>
					{/key}
				{:else if view === 'health'}
					<HealthProfileSection health={profile.health} focusUnitId={requestedUnitId || unit?.id} />
				{:else}
					<HarvestProfileSection
						harvests={ofSite(profile.harvest?.units)}
						{unitNames}
						onAdd={startHarvest}
					/>
					{#key site?.id}
						<SafetyProfileSection
							safety={{ ...profile.safety, windows: ofSite(profile.safety.windows) }}
							{unitNames}
							units={vietGapUnits}
							onEvaluated={() => void loadProfile(false, true)}
							harvests={ofSite(profile.harvest?.units)}
						/>
					{/key}
				{/if}
			{/if}

			<BottomSheet bind:open={harvestPickerOpen} title={copy.harvest.chooseTitle}>
				<div style="display: grid; gap: 8px; margin-top: 8px">
					{#each activeUnits as unit (unit.id)}
						<Button
							variant="tonal-green"
							size="m"
							full
							onclick={() => {
								harvestPickerOpen = false;
								openHarvest(unit.id);
							}}
						>
							{unit.label}
						</Button>
					{/each}
				</div>
			</BottomSheet>
			<BottomSheet bind:open={harvestOpen} title={copy.harvest.add}>
				{#key harvestId}
					<HarvestForm
						class="border-0 p-0"
						targetName={activeUnits.find((unit) => unit.id === harvestUnitId)?.label}
						initial={{ harvestedAt: vietnamNowInput() }}
						allowFinished
						loading={saving}
						error={sheetError ?? undefined}
						onsubmit={(value) => void saveHarvest(value)}
					/>
				{/key}
			</BottomSheet>

			{#if profile.farm}
				<ProfileEditSheet
					bind:open={editingProfile}
					farm={profile.farm}
					{saving}
					{staleMessage}
					errorMessage={sheetError}
					onsubmit={saveProfile}
					onreload={reloadProfile}
					onVoiceEdit={() => askAssistant(copy.forms.voiceEditPrompt)}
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
		{:else}
			{#if !view}
				<div style="position: relative; height: 200px; overflow: hidden"><GardenScene /></div>
			{/if}
			{#if profileLoading}
				<div
					role="status"
					style="position: relative; margin: {view ? 0 : -40}px 16px 0; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #FFFFFF; border-radius: 22px; box-shadow: {cardShadow}"
				>
					<Skeleton class="h-8 w-1/2" />
					<Skeleton class="h-24 w-full rounded-block" />
					<Skeleton class="h-24 w-full rounded-block" />
					<p style="margin: 0; font-size: 13px; color: #5F6F66">{copy.loading}</p>
				</div>
			{:else if profileError}
				<div
					role="alert"
					style="position: relative; margin: {view ? 0 : -40}px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: {cardShadow}"
				>
					<ErrorState
						title={copy.errorTitle}
						description={profileError || copy.errorDetail}
						actionLabel="Thử lại"
						onAction={() => void loadProfile(true, true)}
					/>
				</div>
			{/if}
		{/if}

		{#if !view}
			<AccountLinks onLogout={() => (confirmLogout = true)} />
		{/if}
	</main>

	<Toast bind:open={toastOpen} message={toastMessage} />
	{#if !view}
		<PrimaryBottomNav active="profile" />
	{/if}
	<ConfirmDialog
		bind:open={confirmTask}
		title={copy.plan.completeTitle}
		description={copy.plan.completeDescription(taskToComplete?.title ?? '')}
		confirmLabel={copy.plan.completeConfirm}
		cancelLabel={copy.plan.completeCancel}
		icon="check"
		onConfirm={() => void completeTask()}
	/>
	<ConfirmDialog
		bind:open={confirmLogout}
		title="Đăng xuất?"
		description="Bạn sẽ cần đăng nhập lại để tiếp tục dùng NomoGreen."
		confirmLabel="Đăng xuất"
		cancelLabel="Ở lại"
		icon="dang-xuat"
		onConfirm={() => void handleLogout()}
	/>
</div>
