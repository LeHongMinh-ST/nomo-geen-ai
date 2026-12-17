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
		onOpenDetail?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		data,
		loading = false,
		error,
		onRetry,
		onOpenDetail,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const isCrop = $derived(data?.kind !== 'livestock');
	const elapsed = $derived(
		data ? Math.max(0, Math.min(data.totalDays, Math.round(data.totalDays - data.remainingDays))) : 0
	);
	const statusLabels = $derived(
		isCrop ? safetyCopy.safetyWindow.statusLabels : safetyCopy.safetyWindow.statusLabelsLivestock
	);
	const sensitiveGroups = $derived(
		(data?.sensitiveGroups?.length ?? 0) > 0
			? (data?.sensitiveGroups ?? []).join(', ')
			: safetyCopy.safetyWindow.defaultSensitiveGroups.join(', ')
	);
</script>

<article
	class={cn(
		'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
	aria-label={safetyCopy.safetyWindow.cardTitle}
>
	{#if loading}
		<div class="flex items-center gap-4" role="status">
			<Skeleton class="size-[72px] shrink-0 rounded-pill" />
			<div class="flex flex-1 flex-col gap-2">
				<Skeleton class="h-5 w-1/2" />
				<Skeleton class="h-4 w-2/3" />
				<Skeleton class="h-4 w-1/2" />
			</div>
		</div>
		<p class="m-0 type-caption text-ink-2">{safetyCopy.safetyWindow.loading}</p>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={safetyCopy.safetyWindow.errorTitle}
			description={error}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if data}
		<div class="flex items-start gap-4">
			<CountdownRing
				remaining={data.remainingDays}
				total={data.totalDays}
				{statusLabels}
				warnTone={isCrop ? 'yellow' : 'orange'}
				size="sm"
				note={safetyCopy.safetyWindow.elapsedOf(elapsed, data.totalDays)}
			/>
			<div class="flex min-w-0 flex-1 flex-col gap-1.5">
				<div class="flex items-start gap-2">
					<Icon name="an-toan" size={20} strokeWidth={1.75} class="mt-0.5 shrink-0 text-green-700" />
					<div class="flex min-w-0 flex-1 flex-col">
						<h3 class="m-0 text-16 font-semibold text-ink">{data.targetName}</h3>
						<p class="m-0 type-caption text-ink-2">
							{isCrop ? safetyCopy.safetyWindow.cropTerm : safetyCopy.safetyWindow.livestockTerm}
							{#if data.productName}
								· {data.productName}
							{/if}
						</p>
					</div>
				</div>
				{#if data.activeIngredient}
					<p class="m-0 type-caption text-ink-2">
						{safetyCopy.safetyWindow.fields.activeIngredient}: {data.activeIngredient}
					</p>
				{/if}
				{#if data.dose}
					<p class="m-0 type-caption text-ink-2">
						{safetyCopy.safetyWindow.fields.dose}: {data.dose}
					</p>
				{/if}
				{#if data.lastUsedAt}
					<p class="m-0 type-caption text-ink-2">
						{safetyCopy.safetyWindow.fields.lastUsedAt}: {data.lastUsedAt}
					</p>
				{/if}
				{#if data.safeAt}
					<p class="m-0 text-14 font-medium text-ink">
						{safetyCopy.safetyWindow.fields.safeAt}: {data.safeAt}
					</p>
				{/if}
			</div>
		</div>

		{#if data.sensitiveSafeAt}
			<div class="rounded-block border border-orange-border bg-orange-50 p-3">
				<p class="m-0 type-caption text-orange-ink-2">
					{safetyCopy.preHarvest.sensitiveOthers(sensitiveGroups, data.sensitiveSafeAt)}
				</p>
				{#if data.safeAt}
					<p class="m-0 type-caption text-orange-ink-2">
						{safetyCopy.preHarvest.sensitiveAdults(data.safeAt)}
					</p>
				{/if}
			</div>
		{/if}

		{#if onOpenDetail}
			<Button variant="tonal-green" size="m" full {disabled} onclick={onOpenDetail}>
				{safetyCopy.safetyWindow.openDetail}
			</Button>
		{/if}
	{:else}
		<InlineBanner tone="info" title={safetyCopy.safetyWindow.emptyTitle} description={safetyCopy.safetyWindow.emptyDetail} />
	{/if}
</article>
