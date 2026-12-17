<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { AlternativePlan } from '../types';

	interface Props {
		plans: AlternativePlan[];
		title?: string;
		hint?: string;
		onselect?: (plan: AlternativePlan) => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		plans,
		title = safetyCopy.verdict.alternativeTitle,
		hint = safetyCopy.verdict.alternativeHint,
		onselect,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const ordered = $derived(
		plans
			.map((plan, index) => ({ plan, index }))
			.sort(
				(a, b) =>
					Number(Boolean(b.plan.nonChemical)) - Number(Boolean(a.plan.nonChemical)) ||
					a.index - b.index
			)
			.map((item) => item.plan)
	);
</script>

{#snippet planContent(plan: AlternativePlan, index: number)}
	<span
		class="flex size-8 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-14 font-semibold text-green-700"
	>
		{index + 1}
	</span>
	<span class="flex min-w-0 flex-1 flex-col gap-1">
		<span class="flex flex-wrap items-center gap-1.5">
			<span class="text-15 font-medium text-ink">{plan.title}</span>
			{#if plan.nonChemical}
				<span class="rounded-pill bg-mint-100 px-2 py-0.5 text-12 font-medium text-green-700">
					{safetyCopy.verdict.alternativeNonChemical}
				</span>
			{/if}
			{#if plan.tag}
				<span class="rounded-pill bg-surface-fill px-2 py-0.5 text-12 text-ink-2">
					{plan.tag}
				</span>
			{/if}
		</span>
		{#if plan.detail}
			<p class="m-0 type-caption text-ink-2">{plan.detail}</p>
		{/if}
	</span>
	{#if onselect}
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 text-ink-2" />
	{/if}
{/snippet}

<section
	class={cn('flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4', className)}
	aria-label={title}
>
	<div class="flex flex-col gap-1">
		<h3 class="m-0 text-17 font-semibold text-ink">{title}</h3>
		{#if hint}
			<p class="m-0 type-caption text-ink-2">{hint}</p>
		{/if}
	</div>

	{#if ordered.length === 0}
		<p class="m-0 type-body text-ink-2">{safetyCopy.verdict.alternativeEmpty}</p>
	{:else}
		<ol class="m-0 flex list-none flex-col gap-2 p-0">
			{#each ordered as plan, index (plan.id ?? `${plan.title}-${index}`)}
				<li>
					{#if onselect}
						<button
							type="button"
							{disabled}
							class="flex min-h-14 w-full items-start gap-3 rounded-block border border-card-border bg-white p-3 text-left transition-colors active:bg-surface-fill disabled:cursor-not-allowed disabled:opacity-60"
							onclick={() => {
								if (disabled) return;
								onselect(plan);
							}}
						>
							{@render planContent(plan, index)}
						</button>
					{:else}
						<div class="flex min-h-14 items-start gap-3 rounded-block border border-card-border bg-white p-3">
							{@render planContent(plan, index)}
						</div>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
</section>
