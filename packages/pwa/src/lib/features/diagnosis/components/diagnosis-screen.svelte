<script lang="ts">
	import QueryProvider from '#lib/query/query-provider.svelte';
	import DiagnosisDashboard from './diagnosis-dashboard.svelte';

	let { pollIntervalMs }: { pollIntervalMs?: number } = $props();
</script>

<QueryProvider>
	<DiagnosisDashboard {pollIntervalMs} />
</QueryProvider>
