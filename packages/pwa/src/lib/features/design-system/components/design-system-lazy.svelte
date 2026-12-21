<script lang="ts">
	import { type Component, onMount } from 'svelte';

	let Screen = $state<Component | null>(null);
	let failed = $state(false);

	onMount(() => {
		let active = true;
		void import('./design-system-screen.svelte')
			.then((module) => {
				if (active) Screen = module.default;
			})
			.catch(() => {
				if (active) failed = true;
			});
		return () => {
			active = false;
		};
	});
</script>

{#if Screen}
	<Screen />
{:else if failed}
	<p role="alert" class="px-4 py-6 text-15 text-red-ink">Không tải được Design System.</p>
{:else}
	<p role="status" class="px-4 py-6 text-15 text-ink-2">Đang tải Design System…</p>
{/if}
