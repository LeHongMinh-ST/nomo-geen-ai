<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		Badge,
		BottomSheet,
		Button,
		ConfirmDialog,
		ErrorState,
		Logo,
		PrimaryBottomNav,
		Skeleton,
		Toast,
	} from '#lib/components';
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
	import {
		fetchWithOfflineCache,
		offlineCacheKey,
		offlineCacheStatus,
	} from '#lib/query/offline-cache.svelte';
	import OfflineDataBanner from '#lib/query/offline-data-banner.svelte';
	import { newUuid } from '#lib/utils/uuid';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { productionProfileCopy } from '../constants';
	import {
		areaLabel,
		formatVietnamDate,
		provenanceBadge,
		vietnamNowInput,
	} from '../profile-model';
	import type { TodayTask } from '../types';
	import CareProfileSection from './CareProfileSection.svelte';
	import GardenProfileSection from './GardenProfileSection.svelte';
	import HarvestProfileSection from './HarvestProfileSection.svelte';
	import HealthProfileSection from './HealthProfileSection.svelte';
	import PlanProfileSection from './PlanProfileSection.svelte';
	import ProfileEditSheet from './ProfileEditSheet.svelte';
	import SafetyProfileSection from './SafetyProfileSection.svelte';
	import SiteEditSheet from './SiteEditSheet.svelte';
	import UnitEditSheet from './UnitEditSheet.svelte';

	const copy = productionProfileCopy;
	const overview = copy.overview;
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

	const household = $derived(authState.session?.household ?? null);
	const userName = $derived(household?.displayName?.trim() || overview.unknownUser);
	const avatarInitial = $derived(userName.charAt(0).toUpperCase() || 'N');
	const roleLabel = $derived(
		authState.session?.account.role === 'ADMIN'
			? 'Quản trị viên'
			: authState.session?.account.role === 'EDITOR'
				? 'Biên tập viên'
				: 'Chủ hộ',
	);
	const todayLabel = formatVietnamDate(new Date());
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
	const siteCount = $derived(profile?.sites.length ?? 0);
	const totalAreaLabel = $derived.by(() => {
		const farmArea = profile?.farm?.areaM2;
		if (farmArea !== null && farmArea !== undefined) return areaLabel(farmArea);
		const sites = (profile?.sites ?? []).filter((site) => site.status === 'ACTIVE');
		const allocated = sites.reduce((sum, site) => sum + (site.areaM2 ?? 0), 0);
		if (allocated > 0) return areaLabel(allocated);
		return overview.onHold;
	});
	const areaIsEstimate = $derived(
		profile?.farm?.areaM2 != null &&
			profile.farm.profileProvenance?.find((entry) => entry.path === 'areaM2')?.status ===
				'approx',
	);
	const scanCount = $derived(profile?.health?.summary.totalCases ?? 0);
	const areaProvenance = $derived(
		profile?.farm
			? provenanceBadge(
					profile.farm.profileProvenance?.find((entry) => entry.path === 'areaM2'),
				)
			: null,
	);
	const contextLabel = $derived.by(() => {
		if (!profile) return '';
		const allUnits = profile.sites.flatMap((site) => site.units ?? []);
		const activeUnitId = profile.plan.activePlan?.unitId;
		const unit =
			(activeUnitId ? allUnits.find((item) => item.id === activeUnitId) : undefined) ??
			allUnits[0];
		const site =
			profile.sites.find((item) => (item.units ?? []).some((u) => u.id === unit?.id)) ??
			profile.sites[0];
		return [site?.name, unit?.speciesLabel].filter(Boolean).join(' · ');
	});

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

	const activeUnits = $derived(
		(profile?.sites ?? []).flatMap((site) =>
			(site.units ?? [])
				.filter((unit) => unit.status === 'ACTIVE')
				.map((unit) => ({ id: unit.id, label: `${unit.speciesLabel} · ${site.name}` })),
		),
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
	const heroButtonStyle =
		'width: 44px; height: 44px; border-radius: 999px; background: #FFFFFF; box-shadow: 0 1px 3px rgba(16,38,26,0.08); display: flex; align-items: center; justify-content: center; flex-shrink: 0;';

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
			await loadProfile(false);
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
			await loadProfile(false);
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
			await loadProfile(false);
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

<div
	class="ng-frame"
	style="height: auto; min-height: 100dvh; overflow: visible; background: #F6F9F7;"
>
	<main
		style="position: relative; padding-bottom: 120px; box-sizing: border-box; background: #F6F9F7;"
		aria-label={copy.title}
	>
		<h1
			style="position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0"
		>
			{copy.title}
		</h1>

		<header style="position: relative; height: 230px">
			<svg
				aria-hidden="true"
				width="390"
				height="250"
				viewBox="0 0 390 250"
				style="position: absolute; left: 0; top: -16px"
			>
				<defs>
					<linearGradient id="ng-farm-sky" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color="#EEF7FC" />
						<stop offset="1" stop-color="#D3ECF8" />
					</linearGradient>
				</defs>
				<rect width="390" height="250" fill="url(#ng-farm-sky)" />
				<circle cx="262" cy="62" r="34" fill="#FFF8DC" opacity="0.6" />
				<circle cx="262" cy="62" r="22" fill="#FFEFB8" />
				<g fill="#FFFFFF">
					<ellipse cx="62" cy="40" rx="50" ry="13" />
					<ellipse cx="88" cy="31" rx="26" ry="13" />
					<ellipse cx="318" cy="30" rx="54" ry="12" />
					<ellipse cx="342" cy="22" rx="26" ry="12" />
				</g>
			</svg>
			<svg
				aria-hidden="true"
				width="390"
				height="150"
				viewBox="0 0 390 150"
				style="position: absolute; left: 0; top: 84px"
			>
				<path
					d="M0 52 C50 30 95 26 140 40 C185 20 240 14 290 32 C330 22 365 24 390 30 V150 H0Z"
					fill="#CFE6D8"
				/>
				<path
					d="M0 74 C70 52 140 56 210 70 C270 58 330 52 390 62 V150 H0Z"
					fill="#B5D98E"
				/>
				<g>
					<rect x="50.5" y="58" width="3" height="12" fill="#8C6A3E" />
					<circle cx="52" cy="54" r="9" fill="#3F8F3A" />
					<rect x="68.5" y="58" width="3" height="9" fill="#8C6A3E" />
					<circle cx="70" cy="55" r="7" fill="#5FAF4E" />
					<rect x="302.5" y="52" width="3" height="12" fill="#8C6A3E" />
					<circle cx="304" cy="48" r="9" fill="#3F8F3A" />
					<rect x="320.5" y="53" width="3" height="9" fill="#8C6A3E" />
					<circle cx="322" cy="50" r="7" fill="#5FAF4E" />
				</g>
				<path d="M0 96 C90 84 200 86 390 92 V150 H0Z" fill="#D3E5A8" />
				<path
					d="M0 106 C100 96 220 98 390 103 M0 116 C110 107 230 109 390 114"
					fill="none"
					stroke="#BCD48A"
					stroke-width="2"
				/>
				<path
					d="M0 118 C40 110 80 112 120 117 C170 109 220 110 270 116 C320 110 360 111 390 114 V150 H0Z"
					fill="#7DBB48"
				/>
			</svg>
			<div
				style="position: absolute; left: 16px; right: 16px; top: 44px; display: flex; align-items: center; justify-content: space-between; z-index: 2; min-height: 44px"
			>
				<button
					type="button"
					class="ng-btn"
					aria-label="Quay lại"
					onclick={() => void goto('/home')}
					style="width: 44px; height: 44px; border-radius: 999px; background: #FFFFFF; box-shadow: 0 1px 3px rgba(16,38,26,0.08); display: flex; align-items: center; justify-content: center; flex-shrink: 0"
				>
					<svg
						aria-hidden="true"
						width="22"
						height="22"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#10261A"
						stroke-width="1.85"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M15 18l-6-6 6-6" />
					</svg>
				</button>
				<div
					style="position: absolute; left: 50%; transform: translateX(-50%); pointer-events: none"
				>
					<Logo width={126} />
				</div>
				<button
					type="button"
					class="ng-btn"
					aria-label={overview.editLabel}
					onclick={openProfile}
					style={heroButtonStyle}
				>
					<svg
						aria-hidden="true"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#1B7A34"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
					</svg>
				</button>
			</div>
		</header>

		{#if profile}
			<section
				style="position: relative; z-index: 2; margin: -96px 16px 0; padding: 0 16px 16px; background: #FFFFFF; border-radius: 22px; box-shadow: {cardShadow}; text-align: center; display: flex; flex-direction: column; align-items: center"
				aria-label={userName}
			>
				<div
					style="width: 84px; height: 84px; margin: -42px auto 0; border-radius: 999px; background: #E4F5E8; border: 4px solid #FFFFFF; box-shadow: 0 4px 14px rgba(16,38,26,0.12); display: flex; align-items: center; justify-content: center; font-size: 30px; font-weight: 600; color: #1B7A34; box-sizing: border-box"
					aria-hidden="true"
				>
					{avatarInitial}
				</div>
				<div style="margin: 8px 0 0; font-size: 22px; line-height: 30px; font-weight: 600">
					{userName}
				</div>
				<p style="margin: 2px 0 0; font-size: 15px; color: #5F6F66">
					{roleLabel} · {locationLabel}
				</p>
				<p style="margin: 2px 0 0; font-size: 13px; color: #3F5560">Hôm nay {todayLabel}</p>
				<div
					style="width: 100%; margin-top: 12px; display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid #EEF3EF; padding-top: 12px"
				>
					<span style="display: flex; flex-direction: column">
						<b style="font-size: 18px; font-weight: 700">{siteCount}</b>
						<span style="font-size: 13px; color: #5F6F66">{overview.stats.sites}</span>
					</span>
					<span style="display: flex; flex-direction: column; align-items: center">
						<b style="font-size: 18px; font-weight: 700">{#if areaIsEstimate}<span>~</span>{/if}{totalAreaLabel}</b>
						<span style="font-size: 13px; color: #5F6F66">{overview.stats.area}</span>
						{#if areaProvenance}
							<Badge tone={areaProvenance.tone} compact showIcon={false}>{areaProvenance.label}</Badge>
						{/if}
					</span>
					<span style="display: flex; flex-direction: column">
						<b style="font-size: 18px; font-weight: 700">{scanCount}</b>
						<span style="font-size: 13px; color: #5F6F66">{overview.stats.scans}</span>
					</span>
				</div>
			</section>

			{#if profileCache?.fromCache}
				<div style="margin: 14px 16px 0">
					<OfflineDataBanner
						label={productionProfileCopy.offlineCacheLabel}
						updatedAt={profileCache.updatedAt}
					/>
				</div>
			{/if}

			<GardenProfileSection
				farm={profile.farm}
				sites={profile.sites}
				areaSummary={profile.areaSummary}
				number={1}
				onEdit={openProfile}
				onEditSite={openSite}
				onEditUnit={openUnit}
			/>
			<CareProfileSection
				sites={profile.sites}
				events={profile.care}
				number={2}
				{contextLabel}
			/>
			<PlanProfileSection
				profilePlan={profile.plan}
				growth={profile.growth}
				{unitNames}
				highlightTaskId={linkedTaskId}
				completing={completingTask}
				onCompleteTask={(task) => {
					// A harvest is more than a tick: it has an amount and a quality.
					if (task.action === 'harvest' && task.unitId) {
						openHarvest(task.unitId);
						return;
					}
					taskToComplete = task;
					confirmTask = true;
				}}
				number={3}
				{contextLabel}
			/>
			<HealthProfileSection
				health={profile.health}
				focusUnitId={requestedUnitId}
				number={5}
				{contextLabel}
			/>
			<HarvestProfileSection
				harvests={profile.harvest?.units ?? []}
				{unitNames}
				number={6}
				onAdd={startHarvest}
			/>
			<SafetyProfileSection
				safety={profile.safety}
				{unitNames}
				units={vietGapUnits}
				harvests={profile.harvest?.units ?? []}
				number={7}
				{contextLabel}
			/>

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
		{:else if profileLoading}
			<div
				role="status"
				style="position: relative; z-index: 2; margin: -96px 16px 0; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #FFFFFF; border-radius: 22px; box-shadow: {cardShadow}"
			>
				<Skeleton class="h-8 w-1/2" />
				<Skeleton class="h-24 w-full rounded-block" />
				<Skeleton class="h-24 w-full rounded-block" />
				<p style="margin: 0; font-size: 13px; color: #5F6F66">{copy.loading}</p>
			</div>
		{:else if profileError}
			<div
				role="alert"
				style="position: relative; z-index: 2; margin: -96px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: {cardShadow}"
			>
				<ErrorState
					title={copy.errorTitle}
					description={profileError || copy.errorDetail}
					actionLabel={'Thử lại'}
					onAction={() => void loadProfile()}
				/>
			</div>
		{/if}

		<section
			aria-label="Tiện ích tài khoản"
			style="margin: 14px 16px 0; padding: 4px 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto('/profile/info')}
				style="display: flex; align-items: center; gap: 14px; min-height: 56px; width: 100%; border-bottom: 1px solid #EEF3EF; color: #10261A; text-align: left"
			>
				<svg
					aria-hidden="true"
					width="22"
					height="22"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#1B7A34"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
				</svg>
				<span style="flex: 1; font-size: 16px">Thông tin cá nhân</span>
				<svg
					aria-hidden="true"
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#8A988F"
					stroke-width="1.85"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M9 18l6-6-6-6" />
				</svg>
			</button>
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto('/profile/settings')}
				style="display: flex; align-items: center; gap: 14px; min-height: 56px; width: 100%; border-bottom: 1px solid #EEF3EF; color: #10261A; text-align: left"
			>
				<svg
					aria-hidden="true"
					width="22"
					height="22"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#1B7A34"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path
						d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
					/>
				</svg>
				<span style="flex: 1; font-size: 16px">Cài đặt</span>
				<svg
					aria-hidden="true"
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#8A988F"
					stroke-width="1.85"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M9 18l6-6-6-6" />
				</svg>
			</button>
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto('/profile/support')}
				style="display: flex; align-items: center; gap: 14px; min-height: 56px; width: 100%; border-bottom: 1px solid #EEF3EF; color: #10261A; text-align: left"
			>
				<svg
					aria-hidden="true"
					width="22"
					height="22"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#1B7A34"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path
						d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3 M12 17h.01"
					/>
				</svg>
				<span style="flex: 1; font-size: 16px">Hỗ trợ</span>
				<svg
					aria-hidden="true"
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#8A988F"
					stroke-width="1.85"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M9 18l6-6-6-6" />
				</svg>
			</button>
			<button
				type="button"
				class="ng-btn"
				onclick={() => (confirmLogout = true)}
				style="display: flex; align-items: center; gap: 14px; min-height: 56px; width: 100%; color: #B42318; text-align: left"
			>
				<svg
					aria-hidden="true"
					width="22"
					height="22"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#B42318"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9" />
				</svg>
				<span style="flex: 1; font-size: 16px; font-weight: 500">Đăng xuất</span>
			</button>
		</section>
	</main>

	<Toast bind:open={toastOpen} message={toastMessage} />
	<PrimaryBottomNav active="profile" />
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
