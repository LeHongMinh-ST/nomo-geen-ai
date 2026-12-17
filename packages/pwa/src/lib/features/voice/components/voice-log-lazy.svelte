<script lang="ts">
	import { type Component, onMount } from 'svelte';

	let Screen = $state<Component | null>(null);

	onMount(async () => {
		const module = await import('./voice-log-screen.svelte');
		Screen = module.default;
	});
</script>

{#if Screen}
	<Screen />
{:else}
	<div class="min-h-dvh bg-white" aria-busy="true"></div>
{/if}
