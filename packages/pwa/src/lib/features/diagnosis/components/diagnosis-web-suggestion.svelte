<script lang="ts">
	import { AiSources } from '#lib/features/assistant';
	import { diagnosisCopy } from '../constants';

	interface Props {
		suggestion: {
			text: string;
			citations: Array<{ title: string; url: string }>;
		};
	}

	let { suggestion }: Props = $props();
	const copy = diagnosisCopy.retake.webSuggestion;
	const sources = $derived(
		suggestion.citations.map((citation) => ({
			title: citation.title,
			url: citation.url,
			source: 'web',
		})),
	);
</script>

<section
	class="flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink"
	aria-label={copy.title}
>
	<h3 class="type-card-title m-0 text-ink">{copy.title}</h3>
	<p class="type-body m-0 text-ink">{suggestion.text}</p>
	<AiSources sources={sources} title={copy.sourcesTitle} note={copy.disclaimer} />
	<p class="type-caption m-0 text-ink-2">{copy.advice}</p>
</section>
