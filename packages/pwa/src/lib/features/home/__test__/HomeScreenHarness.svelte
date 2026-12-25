<script lang="ts">
	import { type QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import type { Component } from 'svelte';
	import HomeScreen from '../components/HomeScreen.svelte';

	let { client, screen: Screen = HomeScreen }: { client: QueryClient; screen?: Component } =
		$props();
</script>

<QueryClientProvider {client}>
	<Screen />
</QueryClientProvider>
