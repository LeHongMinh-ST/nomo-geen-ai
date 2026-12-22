<script lang="ts">
	import '../app.css';
	import { type Component, onMount } from 'svelte';
	import { authState } from '#lib/features/auth';
	import { markOnboardingSeen } from '#lib/features/onboarding';
	import { trackNavigation } from '#lib/kernel/navigation/history-stack';
	import { createRouteTransitionHandler } from '#lib/kernel/navigation/route-transitions';
	import { applyTextScale, loadAppSettings } from '#lib/kernel/settings/app-settings';
	import QueryProvider from '#lib/query/query-provider.svelte';
	import { dev } from '$app/env';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	let OfflineShell = $state<Component | null>(null);

	// Lazy shell chunk keeps the offline banner/queue sheet out of every route's first-load budget.
	onMount(() => {
		let cancelled = false;
		void import('#lib/features/pwa').then((module) => {
			if (!cancelled) OfflineShell = module.PwaOfflineShell;
		});
		return () => {
			cancelled = true;
		};
	});

	onNavigate(createRouteTransitionHandler());
	$effect(() => {
		const session = authState.session;
		if (session) markOnboardingSeen();
		const household = session?.household;
		applyTextScale(
			household ? household.textScale === 'large' : loadAppSettings().largeText
		);
	});

	// SvelteKit chỉ tự kiểm tra SW khi full navigation/error recovery.
	// Chủ động gọi registration.update() sau mỗi điều hướng client để nhận bản deploy mới.
	afterNavigate((navigation) => {
		const url = navigation.to?.url;
		trackNavigation({
			type: navigation.type,
			path: url ? `${url.pathname}${url.search}` : '/',
			delta: navigation.type === 'popstate' ? navigation.delta : undefined
		});

		if (dev || !('serviceWorker' in navigator)) return;
		void navigator.serviceWorker
			.getRegistration()
			.then((registration) => registration?.update())
			.catch(() => undefined);
	});
</script>

{#if OfflineShell}
	<OfflineShell />
{/if}
<QueryProvider>
	{@render children()}
</QueryProvider>
