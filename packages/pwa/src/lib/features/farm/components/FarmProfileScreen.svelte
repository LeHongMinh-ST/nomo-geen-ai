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
	<div
		class="ng-frame"
		style="height: auto; min-height: 100dvh; overflow: visible; background: #F6F9F7;"
		role="status"
		aria-label="Đang tải hồ sơ vườn"
	>
		<div
			style="margin: 16px; padding: 16px; display: flex; flex-direction: column; gap: 12px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			<Skeleton class="h-8 w-1/2" />
			<Skeleton class="h-24 w-full rounded-block" />
			<Skeleton class="h-24 w-full rounded-block" />
			<p style="margin: 0; font-size: 13px; color: #5F6F66">Đang tải hồ sơ vườn…</p>
		</div>
	</div>
{/if}
