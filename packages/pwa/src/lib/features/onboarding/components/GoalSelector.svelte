<script lang="ts">
	import { InlineBanner } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';

	interface Props {
		values?: string[];
		disabled?: boolean;
		error?: string;
		showOrganicNote?: boolean;
		class?: string;
		onchange?: (values: string[]) => void;
	}

	let {
		values = $bindable<string[]>([]),
		disabled = false,
		error,
		showOrganicNote = true,
		class: className = '',
		onchange
	}: Props = $props();

	const copy = onboardingFlowCopy.goal;

	function toggle(value: string) {
		if (disabled) return;
		const next = values.includes(value)
			? values.filter((item) => item !== value)
			: [...values, value];
		values = next;
		onchange?.(next);
	}
</script>

<fieldset class={cn('m-0 flex flex-col gap-2 border-0 p-0', className)} aria-label={copy.title}>
	<legend class="p-0">
		<span class="type-section block text-ink">{copy.title}</span>
		<span class="mt-1 block type-caption font-normal text-ink-2">{copy.subtitle}</span>
	</legend>
	<div class="flex flex-wrap gap-2">
		{#each copy.options as option (option.value)}
			{@const selected = values.includes(option.value)}
			<button
				type="button"
				aria-pressed={selected}
				{disabled}
				class={cn(
					'min-h-11 rounded-pill border px-4 text-15 transition-colors disabled:cursor-not-allowed disabled:opacity-60',
					selected
						? 'border-green-600 bg-green-600 font-medium text-white active:bg-green-pressed'
						: 'border-line bg-white font-normal text-green-700 active:bg-mint-50'
				)}
				onclick={() => toggle(option.value)}
			>
				{option.label}
			</button>
		{/each}
	</div>
	{#if showOrganicNote}
		<p class="m-0 type-caption text-ink-2">{copy.organicNote}</p>
	{/if}
	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}
</fieldset>
