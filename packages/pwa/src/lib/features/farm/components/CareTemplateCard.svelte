<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { farmCopy } from '../constants';
	import type { CareTemplateData } from '../types';

	interface Props {
		template?: CareTemplateData | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onViewTimeline?: (template: CareTemplateData) => void;
		onApply?: (template: CareTemplateData) => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		template,
		loading = false,
		error,
		onRetry,
		onViewTimeline,
		onApply,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const copy = farmCopy.templates;
	const statusTone = $derived(
		template?.status === 'approved'
			? 'safe'
			: template?.status === 'pending'
				? 'warn'
				: 'neutral'
	);
	const statusLabel = $derived(
		template
			? (template.statusLabel ?? (template.status ? copy.statusLabels[template.status] : undefined))
			: undefined
	);
	const hasApproval = $derived(
		Boolean(template?.sourceLabel || template?.approvedBy || template?.approvedAtLabel)
	);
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
		<Skeleton class="h-4 w-1/2" />
		<Skeleton class="h-16 w-full rounded-block" />
		<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
	</div>
{:else if error}
	<InlineBanner
		tone="danger"
		title={copy.errorTitle}
		description={error || copy.errorDetail}
		actionLabel={onRetry ? farmCopy.common.retry : undefined}
		onAction={onRetry}
		class={className}
	/>
{:else if !template}
	<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} class={className} />
{:else}
	<section
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			<span
				class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
			>
				<Icon name="lich" size={22} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				<div class="flex flex-wrap items-center gap-2">
					<h2 class="type-card-title m-0 text-ink">{template.name}</h2>
					{#if template.status && statusLabel}
						<Badge tone={statusTone} compact>{statusLabel}</Badge>
					{/if}
				</div>
				{#if template.description}
					<p class="m-0 type-caption text-ink-2">{template.description}</p>
				{/if}
				<span class="type-caption text-ink-2">
					{[template.kindLabel, template.regionLabel].filter(Boolean).join(' · ')}
				</span>
			</div>
		</header>

		<div class="flex flex-wrap gap-2">
			{#if template.durationLabel}
				<span class="inline-flex items-center gap-1 rounded-pill border border-line-soft bg-mint-50 px-3 py-1 text-13 text-ink">
					<Icon name="clock" size={14} strokeWidth={1.75} class="text-green-700" />
					{copy.duration}: <span class="font-medium">{template.durationLabel}</span>
				</span>
			{/if}
			{#if template.taskCount !== undefined}
				<span class="inline-flex items-center gap-1 rounded-pill border border-line-soft bg-mint-50 px-3 py-1 text-13 text-ink">
					<Icon name="nhat-ky" size={14} strokeWidth={1.75} class="text-green-700" />
					{copy.taskCount(template.taskCount)}
				</span>
			{/if}
		</div>

		<div class="flex flex-col gap-1.5 rounded-block border border-line-soft bg-surface-tint p-3">
			{#if hasApproval}
				{#if template.sourceLabel}
					<dl class="m-0 flex gap-2 type-caption text-ink-2">
						<dt class="shrink-0 font-medium">{copy.source}:</dt>
						<dd class="m-0 text-ink">{template.sourceLabel}</dd>
					</dl>
				{/if}
				{#if template.approvedBy}
					<dl class="m-0 flex gap-2 type-caption text-ink-2">
						<dt class="shrink-0 font-medium">{copy.approvedBy}:</dt>
						<dd class="m-0 text-ink">{template.approvedBy}</dd>
					</dl>
				{/if}
				{#if template.approvedAtLabel}
					<dl class="m-0 flex gap-2 type-caption text-ink-2">
						<dt class="shrink-0 font-medium">{copy.approvedAt}:</dt>
						<dd class="m-0 text-ink">{template.approvedAtLabel}</dd>
					</dl>
				{/if}
			{:else}
				<span class="type-caption text-ink-2">{copy.noSource}</span>
			{/if}
		</div>

		<p class="m-0 type-caption text-ink-2">{copy.templateNote}</p>

		<div class="flex flex-col gap-2">
			{#if onApply}
				<Button variant="primary" size="l" full disabled={disabled} onclick={() => onApply(template)}>
					{copy.applyTemplate}
				</Button>
			{/if}
			{#if onViewTimeline}
				<Button
					variant="tonal-green"
					size="m"
					full
					disabled={disabled}
					onclick={() => onViewTimeline(template)}
				>
					{copy.viewTimeline}
				</Button>
			{/if}
		</div>
	</section>
{/if}
