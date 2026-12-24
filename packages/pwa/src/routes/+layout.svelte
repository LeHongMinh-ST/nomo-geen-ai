<script lang="ts">
	import '../app.css';
	import { type Component, onMount } from 'svelte';
	import { authState } from '#lib/features/auth';
	import { markOnboardingSeen } from '#lib/features/onboarding';
	import { unlockSpeechPlayer } from '#lib/kernel/audio/speech-player';
	import { trackNavigation } from '#lib/kernel/navigation/history-stack';
	import {
		animateScreen,
		noteNavigationDirection,
		type RouteDirection
	} from '#lib/kernel/navigation/route-transitions';
	import { applyTextScale, loadAppSettings } from '#lib/kernel/settings/app-settings';
	import QueryProvider from '#lib/query/query-provider.svelte';
	import { dev } from '$app/env';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	let OfflineShell = $state<Component | null>(null);
	let screenElement: HTMLDivElement | undefined = $state();
	let screenDirection: RouteDirection | null = null;
	const isAdminPath = (pathname: string) =>
		pathname === '/admin' || pathname.startsWith('/admin/');
	const isAdmin = $derived(isAdminPath(page.url.pathname));

	onMount(unlockSpeechPlayer);

	// Lazy shell chunk keeps the offline banner/queue sheet out of every route's first-load budget.
	$effect(() => {
		if (isAdmin) return;
		let cancelled = false;
		void import('#lib/pwa').then((module) => {
			if (!cancelled) OfflineShell = module.PwaOfflineShell;
		});
		return () => {
			cancelled = true;
		};
	});

	onNavigate((navigation) => {
		const target = navigation.to?.url.pathname ?? '';
		screenDirection = isAdminPath(target) ? null : noteNavigationDirection(navigation);
	});
	$effect(() => {
		if (isAdmin) {
			applyTextScale(false);
			return;
		}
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
		const direction = isAdminPath(navigation.to?.url.pathname ?? '') ? null : screenDirection;
		screenDirection = null;
		if (direction) animateScreen(screenElement, direction);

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

	{#if !isAdmin && OfflineShell}
		<OfflineShell />
	{/if}
<QueryProvider>
	<div class="app-screen" bind:this={screenElement}>
		{@render children()}
	</div>
</QueryProvider>

<style>
	/* Fixed to one viewport for the containing block of fixed controls inside the
	   animated screen; tall pages overflow visually as before. */
	.app-screen {
		height: 100dvh;
		overflow-x: clip;
	}
</style>
