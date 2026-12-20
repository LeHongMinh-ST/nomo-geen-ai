<script lang="ts">
	import { type Component, onMount } from 'svelte';
	import { Skeleton } from '#lib/components';

	let Dashboard = $state<Component | null>(null);

	onMount(() => {
		void import('./FarmProfileDashboard.svelte').then((module) => {
			Dashboard = module.default;
		});
	});
</script>

{#if Dashboard}
	<Dashboard />
{:else}
	<div class="app-frame flex min-h-dvh flex-col gap-3 bg-surface-board px-4 pt-6" role="status" aria-label="Đang tải hồ sơ vườn">
		<Skeleton class="h-8 w-1/2" />
		<Skeleton class="h-24 w-full rounded-block" />
		<Skeleton class="h-24 w-full rounded-block" />
		<p class="m-0 type-caption text-ink-2">Đang tải hồ sơ vườn…</p>
	</div>
{/if}
