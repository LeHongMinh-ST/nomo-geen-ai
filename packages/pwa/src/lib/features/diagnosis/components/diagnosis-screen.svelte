<script lang="ts">
	import { type Component, onMount } from 'svelte';
	import { Skeleton } from '#lib/components';
	import QueryProvider from '#lib/query/query-provider.svelte';

	let { pollIntervalMs }: { pollIntervalMs?: number } = $props();
	let ResultScreen = $state<Component<{ pollIntervalMs?: number }> | null>(null);

	onMount(() => {
		void import('./diagnosis-result-screen.svelte').then((module) => {
			ResultScreen = module.default;
		});
	});
</script>

<QueryProvider>
	{#if ResultScreen}
		<ResultScreen {pollIntervalMs} />
	{:else}
		<div
			class="app-frame flex min-h-dvh flex-col gap-3 bg-surface-board px-4 pt-6"
			role="status"
			aria-label="Đang tải chẩn đoán ảnh"
		>
			<Skeleton class="h-8 w-1/2" />
			<Skeleton class="h-48 w-full rounded-block" />
			<Skeleton class="h-24 w-full rounded-block" />
			<p class="m-0 type-caption text-ink-2">Đang tải chẩn đoán ảnh…</p>
		</div>
	{/if}
</QueryProvider>
