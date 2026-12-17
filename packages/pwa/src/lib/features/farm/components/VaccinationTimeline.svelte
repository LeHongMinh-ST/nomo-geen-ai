<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { VaccinationItem, VaccinationStatus } from '../types';

	interface Props {
		items: VaccinationItem[];
		title?: string;
		sourceNote?: string;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onRecord?: (item: VaccinationItem) => void;
		onCheckBeforeInject?: (item: VaccinationItem) => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		items,
		title = farmCopy.herd.vaccine.title,
		sourceNote,
		loading = false,
		error,
		onRetry,
		onRecord,
		onCheckBeforeInject,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.herd.vaccine;
	const toneMap: Record<VaccinationStatus, 'safe' | 'warn' | 'danger' | 'info' | 'neutral'> = {
		done: 'safe',
		due: 'warn',
		upcoming: 'info',
		overdue: 'danger',
		skipped: 'neutral'
	};
</script>

<section class={cn('flex flex-col gap-3', className)}>
	{#if title}
		<h2 class="type-section m-0 text-ink">{title}</h2>
	{/if}

	{#if loading}
		<div class="flex flex-col gap-2.5">
			<SkeletonRow />
			<SkeletonRow />
			<p class="m-0 type-caption text-ink-2" role="status">{copy.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={copy.errorTitle}
			description={error || copy.errorDetail}
			actionLabel={onRetry ? farmCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if items.length === 0}
		<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
	{:else}
		<ol class="m-0 flex list-none flex-col gap-2 p-0">
			{#each items as item (item.id)}
				{@const hasCheck = Boolean(onCheckBeforeInject && item.requiresCheck !== false)}
				{@const showActions = item.status !== 'done' && (hasCheck || Boolean(onRecord))}
				<li
					class={cn(
						'flex flex-col gap-2.5 rounded-block border-[1.5px] p-3 text-ink',
						item.status === 'done'
							? 'border-mint-200 bg-surface-tint'
							: 'border-card-border bg-white'
					)}
				>
					<div class="flex items-start gap-3">
						<span
							class={cn(
								'flex min-h-12 w-14 shrink-0 flex-col items-center justify-center rounded-block border border-line-soft px-1 text-center',
								item.status === 'done' || item.status === 'skipped'
									? 'bg-white'
									: 'bg-mint-50'
							)}
						>
							<span
								class={cn(
									'text-13 leading-4 font-semibold',
									item.status === 'done' || item.status === 'skipped'
										? 'text-ink-2'
										: 'text-blue-600'
								)}
							>
								{item.dueDayLabel ?? item.dueDateLabel ?? '—'}
							</span>
							{#if item.dueDayLabel && item.dueDateLabel}
								<span class="type-caption text-ink-2">{item.dueDateLabel}</span>
							{/if}
						</span>
						<div class="flex min-w-0 flex-1 flex-col gap-1">
							<div class="flex flex-wrap items-center gap-1.5">
								<span class="text-16 leading-6 font-medium text-ink">{item.name}</span>
								<Badge
									tone={toneMap[item.status]}
									compact
									icon={copy.statusIcons[item.status]}
								>
									{item.statusLabel ?? copy.statusLabels[item.status]}
								</Badge>
							</div>
							{#if item.method || item.doseLabel}
								<span class="type-caption text-ink-2">
									{[item.method, item.doseLabel].filter(Boolean).join(' · ')}
								</span>
							{/if}
							{#if item.note}
								<span class="type-caption text-ink-2">{item.note}</span>
							{/if}
							{#if item.doneAtLabel}
								<span class="flex items-center gap-1 type-caption text-green-700">
									<Icon name="check" size={14} strokeWidth={2} />
									{item.doneAtLabel}
								</span>
							{/if}
						</div>
					</div>

					{#if showActions}
						<div class="flex flex-wrap gap-2">
							{#if hasCheck && onCheckBeforeInject}
								<Button
									variant="tonal-green"
									size="m"
									{disabled}
									onclick={() => onCheckBeforeInject(item)}
								>
									<Icon name="sparkle" size={17} strokeWidth={1.75} />
									{copy.checkCta}
								</Button>
							{/if}
							{#if onRecord}
								<Button
									variant={hasCheck ? 'tonal-blue' : 'tonal-green'}
									size="m"
									{disabled}
									onclick={() => onRecord(item)}
								>
									<Icon name="tiem-phong" size={17} strokeWidth={1.75} />
									{copy.recordCta}
								</Button>
							{/if}
						</div>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}

	<p class="m-0 type-caption text-ink-2">{sourceNote ?? copy.noteTemplate}</p>
</section>
