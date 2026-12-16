<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { queryClient } from '#lib/query/client';
	import { initWebVitals } from '#lib/perf/web-vitals';
	import { installManager } from '#lib/pwa/install.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	async function registerServiceWorker(): Promise<void> {
		if (!import.meta.env.PROD) return;
		const { registerSW } = await import('virtual:pwa-register');
		registerSW({ immediate: true });
	}

	onMount(() => {
		installManager.init();
		initWebVitals();
		void registerServiceWorker();

		return () => installManager.dispose();
	});
</script>

<QueryClientProvider client={queryClient}>
	{@render children()}
</QueryClientProvider>
