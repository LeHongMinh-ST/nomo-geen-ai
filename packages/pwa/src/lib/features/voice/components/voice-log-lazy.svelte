<script lang="ts">
	import { type Component, onMount } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import { voiceLogCopy } from '../constants';

	let Screen = $state<Component | null>(null);
	let failed = $state(false);

	async function load(): Promise<void> {
		failed = false;
		try {
			const module = await import('./voice-log-screen.svelte');
			Screen = module.default;
		} catch {
			failed = true;
		}
	}

	onMount(() => {
		void load();
	});
</script>

{#if Screen}
	<Screen />
{:else if failed}
	<div class="app-frame flex min-h-dvh flex-col items-center justify-center gap-3 bg-white px-6 text-center">
		<p class="m-0 text-17 font-semibold text-ink">{voiceLogCopy.lazyLoadErrorTitle}</p>
		<p class="m-0 text-15 leading-6 text-ink-2">{voiceLogCopy.lazyLoadErrorDescription}</p>
		<Button variant="primary" size="m" onclick={() => void load()}>
			{voiceLogCopy.lazyLoadRetry}
		</Button>
	</div>
{:else}
	<div class="min-h-dvh bg-white" aria-busy="true"></div>
{/if}
