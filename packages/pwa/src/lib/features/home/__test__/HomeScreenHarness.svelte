<script lang="ts">
	import { type QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import HomeScreen from '../components/home-screen.svelte';

	let { client }: { client: QueryClient } = $props();
</script>

<QueryClientProvider {client}>
	<HomeScreen />
</QueryClientProvider>
