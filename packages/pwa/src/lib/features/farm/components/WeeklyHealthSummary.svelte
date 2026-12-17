<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { WeeklyHealthData } from '../types';

	interface Props {
		data?: WeeklyHealthData | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onReadAloud?: () => void;
		readingAloud?: boolean;
		disabled?: boolean;
		class?: string;
	}

	let {
		data,
		loading = false,
		error,
		onRetry,
		onReadAloud,
		readingAloud = false,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.templates;
	const toneMap = {
		safe: 'safe',
		warn: 'warn',
		danger: 'danger',
		info: 'info'
	} as const;
</script>

{#if loading}
	<div
		role="status"
		class={cn(
			'flex flex-col gap-2 rounded-card border-[1.5px] border-card-border bg-white p-4',
			className
		)}
	>
		<Skeleton class="h-5 w-1/2" />
		<Skeleton class="h-4 w-full" />
		<Skeleton class="h-4 w-3/4" />
		<p class="m-0 type-caption text-ink-2">{copy.weekLoading}</p>
	</div>
{:else if error}
	<InlineBanner
		tone="danger"
		title={copy.weekErrorTitle}
		description={error || copy.weekErrorDetail}
		actionLabel={onRetry ? farmCopy.common.retry : undefined}
		onAction={onRetry}
		class={className}
	/>
{:else if !data || data.lines.length === 0}
	<EmptyState
		title={copy.weekEmptyTitle}
		description={copy.weekEmptyDescription}
		class={className}
	/>
{:else}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start justify-between gap-3">
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="type-caption text-ink-2">{copy.weekDefaultLabel}</span>
				<h2 class="type-card-title m-0 text-ink">{data.weekLabel ?? copy.weekDefaultLabel}</h2>
			</div>
			{#if onReadAloud}
				<Button
					variant="tonal-green"
					size="m"
					loading={readingAloud}
					disabled={disabled || readingAloud}
					onclick={onReadAloud}
				>
					{#if !readingAloud}
						<Icon name="giong-noi" size={17} strokeWidth={1.75} />
					{/if}
					{readingAloud ? copy.weekReading : copy.weekReadAloud}
				</Button>
			{/if}
		</header>

		{#if data.score !== undefined && data.score !== null}
			<div class="flex justify-center rounded-block border border-line-soft bg-surface-tint p-2">
				<HealthScoreGauge
					score={data.score}
					label={data.scoreLabel ?? copy.weekDefaultLabel}
					source={data.deltaLabel}
					size="sm"
				/>
			</div>
		{/if}

		<ul class="m-0 flex list-none flex-col gap-1.5 p-0">
			{#each data.lines as line, index (index)}
				<li class="flex items-start gap-2 type-body text-ink">
					<span class="mt-2 block size-1.5 shrink-0 rounded-pill bg-green-action" aria-hidden="true"></span>
					<span>{line}</span>
				</li>
			{/each}
		</ul>

		{#if data.highlights && data.highlights.length > 0}
			<ul class="m-0 grid list-none grid-cols-2 gap-2 p-0">
				{#each data.highlights as item (item.label)}
					<li class="flex flex-col gap-1 rounded-block-sm border border-line-soft bg-surface-tint p-2.5">
						<span class="type-caption text-ink-2">{item.label}</span>
						{#if item.tone}
							<Badge tone={toneMap[item.tone]} compact>{item.value}</Badge>
						{:else}
							<span class="text-15 font-semibold text-ink">{item.value}</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		<p class="m-0 type-caption text-ink-2">{data.sourceLabel ?? copy.weekSource}</p>
	</section>
{/if}
