<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { ActionTypeOption } from '../types';

	interface Props {
		options: ActionTypeOption[];
		value?: string;
		onselect?: (value: string, option: ActionTypeOption) => void;
		label?: string;
		hint?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		emptyText?: string;
		disabled?: boolean;
		class?: string;
	}

	let {
		options,
		value = '',
		onselect,
		label = safetyCopy.actionPicker.label,
		hint = safetyCopy.actionPicker.hint,
		loading = false,
		error,
		onRetry,
		emptyText = safetyCopy.actionPicker.empty,
		disabled = false,
		class: className = ''
	}: Props = $props();

	function choose(option: ActionTypeOption) {
		if (disabled) return;
		onselect?.(option.value, option);
	}
</script>

<div class={cn('flex flex-col gap-3', className)}>
	<div class="flex flex-col gap-1">
		<span class="text-17 font-semibold text-ink">{label}</span>
		{#if hint}
			<p class="m-0 type-caption text-ink-2">{hint}</p>
		{/if}
	</div>

	{#if loading}
		<div class="flex flex-col gap-2" role="status">
			<Skeleton class="h-4 w-1/2" />
			<div class="grid grid-cols-2 gap-2">
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-16 w-full rounded-block" />
			</div>
			<p class="m-0 type-caption text-ink-2">{safetyCopy.actionPicker.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			description={error}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if options.length === 0}
		<EmptyState title={emptyText} />
	{:else}
		<fieldset class="m-0 grid grid-cols-2 gap-2 border-0 p-0" aria-label={label}>
			{#each options as option (option.value)}
				{@const selected = value === option.value}
				<button
					type="button"
					aria-pressed={selected}
					{disabled}
					class={cn(
						'flex min-h-16 items-center gap-2.5 rounded-block border-[1.5px] p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60',
						selected
							? 'border-green-action bg-mint-50 text-green-700'
							: 'border-card-border bg-white text-ink active:bg-surface-fill'
					)}
					onclick={() => choose(option)}
				>
					<span
						class={cn(
							'flex size-9 shrink-0 items-center justify-center rounded-icon-tile-sm border',
							selected ? 'border-mint-200 bg-white text-green-700' : 'border-divider bg-mint-50 text-green-700'
						)}
					>
						<Icon name={option.icon} size={19} strokeWidth={1.75} />
					</span>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="text-15 font-medium leading-5">{option.label}</span>
						{#if option.description}
							<span class="type-caption text-ink-2">{option.description}</span>
						{/if}
					</span>
				</button>
			{/each}
		</fieldset>
	{/if}
</div>
