<script lang="ts">
	import '../app.css';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { authState } from '#lib/features/auth';
	import { trackNavigation } from '#lib/kernel/navigation/history-stack';
	import { createRouteTransitionHandler } from '#lib/kernel/navigation/route-transitions';
	import { applyTextScale, loadAppSettings } from '#lib/kernel/settings/app-settings';
	import { queryClient } from '#lib/query/client';
	import { dev } from '$app/env';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	onNavigate(createRouteTransitionHandler());
	$effect(() => {
		const household = authState.session?.household;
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

<QueryClientProvider client={queryClient}>
	{@render children()}
</QueryClientProvider>
