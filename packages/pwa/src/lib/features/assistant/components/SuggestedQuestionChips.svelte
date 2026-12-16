<script lang="ts">
	import Chip from '#lib/components/Chip.svelte';
	import type { SuggestedQuestion } from '../types';

	interface Props {
		questions: Array<string | SuggestedQuestion>;
		title?: string;
		onselect?: (question: SuggestedQuestion) => void;
		class?: string;
	}

	let { questions, title, onselect, class: className = '' }: Props = $props();

	const normalized = $derived(
		questions.map((question) =>
			typeof question === 'string' ? { value: question, label: question } : question
		)
	);
</script>

<div class={`flex flex-col gap-2 ${className}`}>
	{#if title}<span class="text-14 font-medium text-ink-2">{title}</span>{/if}
	<div class="flex flex-wrap gap-2">
		{#each normalized as question (question.value)}
			<Chip variant="suggestion" onclick={() => onselect?.(question)}>{question.label}</Chip>
		{/each}
	</div>
</div>
