<script lang="ts">
	import { type QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import DiagnosisDashboard from '../components/diagnosis-dashboard.svelte';

	let { client, pollIntervalMs = 1000 }: { client: QueryClient; pollIntervalMs?: number } =
		$props();
</script>

<QueryClientProvider {client}>
	<DiagnosisDashboard {pollIntervalMs} />
</QueryClientProvider>
