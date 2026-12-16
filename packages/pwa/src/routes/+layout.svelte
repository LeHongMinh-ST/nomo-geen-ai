<script lang="ts">
	import '../app.css';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { createRouteTransitionHandler } from '#lib/kernel/navigation/route-transitions';
	import { queryClient } from '#lib/query/client';
	import { onNavigate } from '$app/navigation';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	onNavigate(createRouteTransitionHandler());
</script>

<QueryClientProvider client={queryClient}>
	{@render children()}
</QueryClientProvider>
