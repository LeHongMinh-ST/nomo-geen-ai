<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Icon } from '#lib/components';
	import type { RetakeView } from '../model';
	import DiagnosisObservation from './diagnosis-observation.svelte';
	import DiagnosisWebSuggestion from './diagnosis-web-suggestion.svelte';

	interface Props {
		retake: RetakeView;
		actions: Snippet;
	}

	let { retake, actions }: Props = $props();
</script>

<article
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink"
>
	<div class="flex items-start gap-3">
		<span
			class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-green-700"
			aria-hidden="true"
		>
			<Icon name="camera" size={22} strokeWidth={1.75} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-1">
			<h3 class="type-card-title m-0 text-ink">{retake.title}</h3>
			<p class="type-body m-0 text-ink-2">{retake.guidance}</p>
		</div>
	</div>
	{#if retake.observation}
		<DiagnosisObservation observation={retake.observation} />
	{/if}
	{#if retake.webSuggestion}
		<DiagnosisWebSuggestion suggestion={retake.webSuggestion} />
	{/if}
	{@render actions()}
</article>
