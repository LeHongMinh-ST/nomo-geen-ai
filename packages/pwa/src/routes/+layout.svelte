<script lang="ts">
	import '../app.css';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { createRouteTransitionHandler } from '#lib/kernel/navigation/route-transitions';
	import { queryClient } from '#lib/query/client';
	import { dev } from '$app/env';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	onNavigate(createRouteTransitionHandler());

	// SvelteKit chỉ tự kiểm tra SW khi full navigation/error recovery.
	// Chủ động gọi registration.update() sau mỗi điều hướng client để nhận bản deploy mới.
	afterNavigate(() => {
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
