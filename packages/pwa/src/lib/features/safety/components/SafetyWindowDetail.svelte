<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import CountdownRing from '#lib/components/CountdownRing.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { SafetyWindowData } from '../types';

	interface Props {
		data?: SafetyWindowData | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onRemind?: () => void;
		reminderSet?: boolean;
		disabled?: boolean;
		class?: string;
	}

	let {
		data,
		loading = false,
		error,
		onRetry,
		onRemind,
		reminderSet = false,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const isCrop = $derived(data?.kind !== 'livestock');
	const elapsed = $derived(
		data ? Math.max(0, Math.min(data.totalDays, Math.round(data.totalDays - data.remainingDays))) : 0
	);
	const safeNow = $derived((data?.remainingDays ?? 1) <= 0);
	const statusLabels = $derived(
		isCrop ? safetyCopy.safetyWindow.statusLabels : safetyCopy.safetyWindow.statusLabelsLivestock
	);
	const groupsLabel = $derived(
		(data?.sensitiveGroups?.length ?? 0) > 0
			? (data?.sensitiveGroups ?? []).join(', ')
			: safetyCopy.safetyWindow.defaultSensitiveGroups.join(', ')
	);
	const reminderLabel = $derived(
		reminderSet
			? isCrop
				? safetyCopy.safetyWindow.reminded
				: safetyCopy.safetyWindow.remindedLivestock
			: isCrop
				? safetyCopy.safetyWindow.remind
				: safetyCopy.safetyWindow.remindLivestock
	);
</script>

<article
	class={cn(
		'flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
	aria-label={
		isCrop ? safetyCopy.safetyWindow.detailTitle : safetyCopy.safetyWindow.detailTitleLivestock
	}
>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">
			{isCrop ? safetyCopy.safetyWindow.detailTitle : safetyCopy.safetyWindow.detailTitleLivestock}
		</h2>
		{#if data}
			<p class="m-0 type-body text-ink-2">{data.targetName}</p>
		{/if}
	</header>

	{#if loading}
		<div class="flex flex-col items-center gap-3" role="status">
			<Skeleton class="size-28 rounded-pill" />
			<Skeleton class="h-5 w-1/2" />
			<Skeleton class="h-4 w-2/3" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.safetyWindow.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={safetyCopy.safetyWindow.errorTitle}
			description={error}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if data}
		<div class="flex flex-col items-center gap-3 rounded-block border border-card-border-soft bg-surface-tint p-4">
			<CountdownRing
				remaining={data.remainingDays}
				total={data.totalDays}
				{statusLabels}
				warnTone={isCrop ? 'yellow' : 'orange'}
				size="lg"
				note={safetyCopy.safetyWindow.elapsedOf(elapsed, data.totalDays)}
			/>
			{#if data.reminderSet || reminderSet}
				<p class="m-0 type-caption text-green-700" role="status">{reminderLabel}</p>
			{/if}
			{#if onRemind}
				<Button
					variant="tonal-blue"
					size="m"
					full
					disabled={disabled || reminderSet || data.reminderSet}
					onclick={() => {
						if (disabled || reminderSet || data.reminderSet) return;
						onRemind();
					}}
				>
					<Icon name="thong-bao" size={18} strokeWidth={1.75} />
					{reminderLabel}
				</Button>
			{/if}
		</div>

		<dl class="m-0 grid grid-cols-1 gap-2">
			{#if data.productName}
				<div class="flex items-start justify-between gap-3 border-b border-line-soft pb-2">
					<dt class="type-caption text-ink-2">{safetyCopy.safetyWindow.fields.product}</dt>
					<dd class="m-0 text-right text-15 font-medium text-ink">{data.productName}</dd>
				</div>
			{/if}
			{#if data.activeIngredient}
				<div class="flex items-start justify-between gap-3 border-b border-line-soft pb-2">
					<dt class="type-caption text-ink-2">{safetyCopy.safetyWindow.fields.activeIngredient}</dt>
					<dd class="m-0 text-right text-15 font-medium text-ink">{data.activeIngredient}</dd>
				</div>
			{/if}
			{#if data.dose}
				<div class="flex items-start justify-between gap-3 border-b border-line-soft pb-2">
					<dt class="type-caption text-ink-2">{safetyCopy.safetyWindow.fields.dose}</dt>
					<dd class="m-0 text-right text-15 font-medium text-ink">{data.dose}</dd>
				</div>
			{/if}
			{#if data.lastUsedAt}
				<div class="flex items-start justify-between gap-3 border-b border-line-soft pb-2">
					<dt class="type-caption text-ink-2">{safetyCopy.safetyWindow.fields.lastUsedAt}</dt>
					<dd class="m-0 text-right text-15 font-medium text-ink">{data.lastUsedAt}</dd>
				</div>
			{/if}
			{#if data.safeAt}
				<div class="flex items-start justify-between gap-3">
					<dt class="type-caption text-ink-2">{safetyCopy.safetyWindow.fields.safeAt}</dt>
					<dd class="m-0 text-right text-15 font-semibold text-green-700">{data.safeAt}</dd>
				</div>
			{/if}
		</dl>

		<section class="flex flex-col gap-2 rounded-block border border-orange-border bg-orange-50 p-3">
			<h3 class="m-0 text-15 font-semibold text-orange-ink-2">
				{safetyCopy.preHarvest.sensitiveTitle}
			</h3>
			<p class="m-0 type-body text-ink">
				{safetyCopy.preHarvest.sensitiveAdults(data.safeAt ?? '—')}
				{#if safeNow}
					· {safetyCopy.safetyWindow.safeNow}
				{/if}
			</p>
			<p class="m-0 type-body text-ink">
				{#if data.sensitiveSafeAt}
					{safetyCopy.preHarvest.sensitiveOthers(groupsLabel, data.sensitiveSafeAt)}
				{:else}
					{safetyCopy.preHarvest.sensitivePending} ({groupsLabel})
				{/if}
			</p>
			<p class="m-0 type-caption text-orange-ink-2">{safetyCopy.safetyWindow.sensitiveRecall}</p>
		</section>

		<section class="flex flex-col gap-2 rounded-block border border-mint-200 bg-mint-50 p-3">
			<h3 class="m-0 text-15 font-semibold text-green-700">
				{safetyCopy.safetyWindow.explanationTitle}
			</h3>
			<p class="m-0 type-body text-ink">
				{data.explanation ?? safetyCopy.safetyWindow.explanationDefault}
			</p>
			<p class="m-0 type-caption text-ink-2">{safetyCopy.safetyWindow.explanationWash}</p>
		</section>

		{#if data.remainingDays <= 0}
			<InlineBanner
				tone="safe"
				title={safetyCopy.safetyWindow.safeNow}
				description={safetyCopy.safetyWindow.statusLabels[2]}
			/>
		{/if}
	{:else}
		<InlineBanner tone="info" title={safetyCopy.safetyWindow.emptyTitle} description={safetyCopy.safetyWindow.emptyDetail} />
	{/if}
</article>
