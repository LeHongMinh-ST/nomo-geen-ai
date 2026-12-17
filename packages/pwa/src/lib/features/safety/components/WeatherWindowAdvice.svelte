<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { WeatherAdvice } from '../types';

	interface Props {
		advice?: WeatherAdvice | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onUseSuggestedTime?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		advice,
		loading = false,
		error,
		onRetry,
		onUseSuggestedTime,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const toneStyles: Record<
		WeatherAdvice['tone'],
		{ wrap: string; ink: string; icon: 'check' | 'alert-dot' | 'x'; tile: string }
	> = {
		safe: {
			wrap: 'border-mint-200 bg-verdict-safe-tint',
			ink: 'text-green-700',
			icon: 'check',
			tile: 'bg-green-action text-white'
		},
		caution: {
			wrap: 'border-orange-border bg-orange-50',
			ink: 'text-orange-ink-2',
			icon: 'alert-dot',
			tile: 'bg-orange-600 text-white'
		},
		unsafe: {
			wrap: 'border-red-border bg-red-wash',
			ink: 'text-red-ink',
			icon: 'x',
			tile: 'bg-red-500 text-white'
		}
	};
</script>

{#if loading}
	<div
		role="status"
		class={cn(
			'flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4',
			className
		)}
	>
		<Skeleton class="h-5 w-2/3" />
		<Skeleton class="h-4 w-full" />
		<p class="m-0 type-caption text-ink-2">{safetyCopy.weather.loading}</p>
	</div>
{:else if error}
	<div class={cn('flex flex-col gap-2', className)}>
		<InlineBanner
			tone="danger"
			title={safetyCopy.weather.errorTitle}
			description={error || safetyCopy.weather.errorDetail}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	</div>
{:else if advice}
	{@const style = toneStyles[advice.tone]}
	<div
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] p-4 text-ink',
			style.wrap,
			className
		)}
	>
		<div class="flex items-start gap-3">
			<span
				class={cn(
					'flex size-10 shrink-0 items-center justify-center rounded-pill',
					style.tile
				)}
			>
				<Icon name={style.icon} size={20} strokeWidth={2.25} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<h3 class={cn('m-0 text-16 font-semibold', style.ink)}>{advice.title}</h3>
				{#if advice.detail}
					<p class="m-0 type-body text-ink-2">{advice.detail}</p>
				{/if}
			</div>
		</div>

		{#if advice.rainProbability !== undefined || advice.wind || advice.temperature}
			<div class="flex flex-wrap gap-2 type-caption text-ink-2">
				{#if advice.rainProbability !== undefined}
					<span class="rounded-pill bg-white/80 px-2.5 py-1">
						{safetyCopy.weather.rain(advice.rainProbability)}
					</span>
				{/if}
				{#if advice.wind}
					<span class="rounded-pill bg-white/80 px-2.5 py-1">
						{safetyCopy.weather.wind(advice.wind)}
					</span>
				{/if}
				{#if advice.temperature}
					<span class="rounded-pill bg-white/80 px-2.5 py-1">
						{safetyCopy.weather.temperature(advice.temperature)}
					</span>
				{/if}
			</div>
		{/if}

		{#if advice.suggestedTimeLabel}
			<div class="flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2.5">
				<span class="text-14 font-medium text-ink">{advice.suggestedTimeLabel}</span>
				{#if onUseSuggestedTime}
					<Button
						variant="tonal-green"
						size="m"
						disabled={disabled}
						onclick={onUseSuggestedTime}
					>
						{safetyCopy.weather.useSuggested}
					</Button>
				{/if}
			</div>
		{/if}
	</div>
{/if}
