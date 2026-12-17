<script lang="ts">
	import { type QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import NotificationsScreen from '../components/notifications-dashboard.svelte';

	let { client }: { client: QueryClient } = $props();
</script>

<QueryClientProvider {client}>
	<NotificationsScreen />
</QueryClientProvider>
