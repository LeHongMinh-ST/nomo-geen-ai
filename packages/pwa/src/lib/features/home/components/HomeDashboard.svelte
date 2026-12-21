<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { type Component, onMount } from 'svelte';
	import { NgIcon, PrimaryBottomNav } from '#lib/components';
	import { authState } from '#lib/features/auth';
	import { notificationsQueryOptions } from '#lib/features/notifications';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { offlineCacheKey, offlineCacheStatus } from '#lib/query/offline-cache.svelte';
	import OfflineDataBanner from '#lib/query/offline-data-banner.svelte';
	import { goto } from '$app/navigation';
	import { homeCopy } from '../constants';
	import { resolveLocationLabel } from '../model';
	import { householdQueryOptions } from '../queries';
	import HomeAiEntry from './HomeAiEntry.svelte';
	import HomeWeatherSection from './HomeWeatherSection.svelte';

	let CareSection = $state<Component<{ householdId: string | null }> | null>(null);

	onMount(() => {
		let cancelled = false;
		void import('./HomeCareSection.svelte').then((module) => {
			if (!cancelled) CareSection = module.default;
		});
		return () => {
			cancelled = true;
		};
	});

	const householdId = $derived(authState.session?.household.householdId ?? null);
	const householdQuery = createQuery(() => householdQueryOptions(householdId));
	const notificationsQuery = createQuery(() => notificationsQueryOptions(householdId));
	const rawHousehold = $derived(householdQuery.data?.household);
	const sessionHousehold = $derived(authState.session?.household);
	const userName = $derived(
		rawHousehold?.displayName?.trim() ||
			sessionHousehold?.displayName?.trim() ||
			'Người dùng NomoGreen',
	);
	const avatarInitial = $derived(userName.charAt(0).toUpperCase() || 'N');
	const provinceCode = $derived(rawHousehold?.provinceCode ?? sessionHousehold?.provinceCode ?? '');
	const communeCode = $derived(rawHousehold?.communeCode ?? sessionHousehold?.communeCode ?? '');
	const locationLabel = $derived(
		provinceCode || communeCode ? resolveLocationLabel(provinceCode, communeCode) : 'Chưa cập nhật địa bàn',
	);
	const greeting = $derived.by(() => {
		const hour = new Date().getHours();
		if (hour < 11) return 'Chào buổi sáng,';
		if (hour < 18) return 'Chào buổi chiều,';
		return 'Chào buổi tối,';
	});
	const unreadCount = $derived(notificationsQuery.data?.unreadCount ?? 0);
	const notificationsLabel = $derived(
		unreadCount > 0 ? `Thông báo, ${unreadCount} tin mới` : 'Thông báo',
	);
	const householdError = $derived(
		householdQuery.isError ? apiErrorMessage(householdQuery.error) : '',
	);
	const cachedEntries = $derived.by(() => {
		const resources = [
			{ resource: 'household' as const, label: homeCopy.offlineCacheLabels.household },
			{ resource: 'weather' as const, label: homeCopy.offlineCacheLabels.weather },
			{ resource: 'careToday' as const, label: homeCopy.offlineCacheLabels.care },
		];
		return resources.flatMap(({ resource, label }) => {
			const key = offlineCacheKey(householdId, resource);
			const status = offlineCacheStatus(key);
			return status?.fromCache ? [{ label, updatedAt: status.updatedAt }] : [];
		});
	});
	const cacheLabel = $derived(
		cachedEntries.length > 0 ? cachedEntries.map((entry) => entry.label).join(', ') : '',
	);
	const cacheUpdatedAt = $derived(
		cachedEntries.length > 0 ? Math.max(...cachedEntries.map((entry) => entry.updatedAt)) : 0,
	);
</script>

<svelte:head>
	<title>{homeCopy.title}</title>
	<meta name="description" content={homeCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-surface-board">
	<header class="flex flex-col gap-4 px-4 pt-5 pb-2">
		<div class="flex items-center gap-3">
			<button
				type="button"
				class="ng-btn flex size-11 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-18 font-semibold text-green-700"
				aria-label="Ảnh đại diện"
				onclick={() => void goto('/profile')}
			>
				{avatarInitial}
			</button>
			<div class="min-w-0 flex-1">
				<h1 class="m-0 text-20 font-semibold leading-tight text-ink">
					{greeting} {userName}
				</h1>
				<p class="m-0 mt-0.5 flex items-center gap-1 type-caption text-ink-2">
					<NgIcon name="pin" size={14} stroke="#4A5C47" />
					{locationLabel}
				</p>
			</div>
			<button
				type="button"
				class="ng-btn relative flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-ink"
				aria-label={notificationsLabel}
				onclick={() => void goto('/notifications')}
			>
				<NgIcon name="bell" size={22} stroke="#33432F" />
				{#if unreadCount > 0}
					<span class="absolute -top-1 -right-1 flex min-h-5 min-w-5 items-center justify-center rounded-pill bg-red-500 px-1 text-12 font-semibold text-white">
						{unreadCount > 99 ? '99+' : unreadCount}
					</span>
				{/if}
			</button>
		</div>
		{#if householdError}
			<p class="m-0 type-caption text-red-ink" role="alert">{householdError}</p>
		{/if}
		{#if cacheLabel}
			<OfflineDataBanner label={cacheLabel} updatedAt={cacheUpdatedAt} />
		{/if}
	</header>

	<main class="flex flex-1 flex-col gap-4 px-4 pt-2 pb-28">
		<HomeWeatherSection {householdId} />
		{#if CareSection}
			<CareSection {householdId} />
		{:else}
			<section
				class="flex min-h-32 flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4"
				aria-label={homeCopy.careTitle}
				aria-busy="true"
			>
				<div class="h-5 w-1/2 animate-pulse rounded-pill bg-surface-fill"></div>
				<div class="h-14 w-full animate-pulse rounded-block bg-surface-fill"></div>
			</section>
		{/if}
		<HomeAiEntry />
	</main>

	<PrimaryBottomNav active="home" />
</div>
