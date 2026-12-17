<script lang="ts">
	import { Button, ButtonLink, Card, Icon } from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';
	import type { CompleteSummaryItem, CompleteTaskItem } from '../types';

	interface Props {
		farmName: string;
		locationLabel?: string;
		regionLabel?: string;
		summary?: CompleteSummaryItem[];
		tasks?: CompleteTaskItem[];
		scheduleHref?: string;
		homeHref?: string;
		loading?: boolean;
		disabled?: boolean;
		class?: string;
		onViewSchedule?: () => void;
		onGoHome?: () => void;
	}

	let {
		farmName,
		locationLabel,
		regionLabel,
		summary = [],
		tasks = [],
		scheduleHref,
		homeHref,
		loading = false,
		disabled = false,
		class: className = '',
		onViewSchedule,
		onGoHome
	}: Props = $props();

	const copy = onboardingFlowCopy.complete;
</script>

<section class={cn('flex flex-col gap-4', className)} aria-label={copy.title(farmName)}>
	<Card class="flex flex-col gap-2 rounded-card p-4">
		<span
			class="flex size-12 items-center justify-center rounded-pill bg-mint-100 text-green-700"
			aria-hidden="true"
		>
			<Icon name="check" size={24} strokeWidth={2.25} />
		</span>
		<h1 class="type-screen-title m-0 text-ink">{copy.title(farmName)}</h1>
		<p class="m-0 type-body text-ink-2">{copy.subtitle}</p>
		<div class="flex flex-col gap-1 rounded-block border border-card-border-soft bg-surface-tint p-3">
			<p class="m-0 flex items-center gap-1.5 text-15 font-medium text-ink">
				<Icon name="vi-tri" size={18} strokeWidth={1.75} class="shrink-0 text-green-700" />
				{locationLabel || copy.locationFallback}
			</p>
			{#if regionLabel}
				<p class="m-0 type-caption text-ink-2">{regionLabel}</p>
			{/if}
		</div>
		{#if summary.length > 0}
			<div class="grid grid-cols-3 gap-2">
				{#each summary as item (item.label)}
					<div class="flex flex-col gap-0.5 rounded-block border border-card-border-soft bg-white p-2.5 text-center">
						<span class="text-17 font-semibold text-ink">{item.value}</span>
						<span class="type-caption text-ink-2">{item.label}</span>
					</div>
				{/each}
			</div>
		{/if}
	</Card>

	<Card class="flex flex-col gap-2 rounded-card p-4">
		<h2 class="type-card-title m-0 text-ink">{copy.tasksTitle}</h2>
		{#if loading}
			<p class="m-0 type-caption text-ink-2" role="status">{copy.loading}</p>
		{:else if tasks.length === 0}
			<p class="m-0 type-caption text-ink-2">{copy.tasksEmpty}</p>
		{:else}
			<ul class="m-0 flex list-none flex-col gap-2 p-0">
				{#each tasks as task (task.id)}
					<li class="flex items-start gap-2.5 rounded-block border border-card-border-soft bg-surface-tint p-2.5">
						<span class="flex size-9 shrink-0 items-center justify-center rounded-icon-tile-sm border border-mint-200 bg-white text-green-700">
							<Icon name={task.icon ?? 'lich'} size={18} strokeWidth={1.75} />
						</span>
						<span class="flex min-w-0 flex-1 flex-col gap-0.5">
							<span class="text-15 font-medium text-ink">{task.label}</span>
							<span class="type-caption text-ink-2">{task.timeLabel}</span>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="m-0 type-caption text-ink-2">{copy.note}</p>
	</Card>

	<div class="flex flex-col gap-2">
		{#if scheduleHref}
			<ButtonLink href={scheduleHref} variant="primary" size="l" full>{copy.viewSchedule}</ButtonLink>
		{:else if onViewSchedule}
			<Button variant="primary" size="l" full {disabled} {loading} onclick={onViewSchedule}>
				{copy.viewSchedule}
			</Button>
		{/if}
		{#if homeHref}
			<ButtonLink href={homeHref} variant="tonal-green" size="l" full>{copy.goHome}</ButtonLink>
		{:else if onGoHome}
			<Button variant="tonal-green" size="l" full {disabled} onclick={onGoHome}>
				{copy.goHome}
			</Button>
		{/if}
	</div>
</section>
