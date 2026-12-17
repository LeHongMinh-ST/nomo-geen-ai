<script lang="ts">
	import type { VerdictLevel } from '#lib/components';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import VerdictCard from '#lib/components/VerdictCard.svelte';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { PreHarvestOutcome, PreHarvestResult } from '../types';
	import DataCompletenessMeter from './DataCompletenessMeter.svelte';
	import DisclaimerNote from './DisclaimerNote.svelte';
	import SensitiveGroupNotice from './SensitiveGroupNotice.svelte';

	interface Props {
		result?: PreHarvestResult | null;
		loading?: boolean;
		error?: string;
		onRetry?: () => void;
		onHarvestForAdults?: () => void;
		onRemindSafeDate?: () => void;
		disabled?: boolean;
		class?: string;
	}

	let {
		result,
		loading = false,
		error,
		onRetry,
		onHarvestForAdults,
		onRemindSafeDate,
		disabled = false,
		class: className = ''
	}: Props = $props();

	const levelByOutcome: Record<PreHarvestOutcome, VerdictLevel> = {
		safe: 'A',
		caution: 'B',
		not_yet: 'C'
	};

	const primary = $derived.by(() => {
		if (!result) return { label: undefined as string | undefined, handler: undefined };
		if (result.outcome === 'safe') {
			if (onHarvestForAdults) {
				return { label: safetyCopy.preHarvest.safeCta, handler: onHarvestForAdults };
			}
			if (onRemindSafeDate) {
				return { label: safetyCopy.preHarvest.remindCta, handler: onRemindSafeDate };
			}
			return { label: undefined, handler: undefined };
		}
		if (result.outcome === 'caution') {
			if (onHarvestForAdults) {
				return { label: safetyCopy.preHarvest.adultsCta, handler: onHarvestForAdults };
			}
			if (onRemindSafeDate) {
				return {
					label: result.sensitiveSafeAt
						? safetyCopy.preHarvest.remindSafeDateCta(result.sensitiveSafeAt)
						: safetyCopy.preHarvest.remindCta,
					handler: onRemindSafeDate
				};
			}
			return { label: undefined, handler: undefined };
		}
		if (onRemindSafeDate) {
			return { label: safetyCopy.preHarvest.remindCta, handler: onRemindSafeDate };
		}
		return { label: undefined, handler: undefined };
	});

	const secondary = $derived.by(() => {
		if (!result) return { label: undefined as string | undefined, handler: undefined };
		const remindLabel = result.sensitiveSafeAt
			? safetyCopy.preHarvest.remindSafeDateCta(result.sensitiveSafeAt)
			: safetyCopy.preHarvest.remindCta;
		if (result.outcome === 'not_yet') return { label: undefined, handler: undefined };
		if (onHarvestForAdults && onRemindSafeDate) {
			return { label: remindLabel, handler: onRemindSafeDate };
		}
		return { label: undefined, handler: undefined };
	});

	const showSensitive = $derived(
		Boolean(result) &&
			(result?.outcome !== 'safe' ||
				(Boolean(result?.sensitiveSafeAt) && result?.sensitiveSafeAt !== result?.safeAt))
	);
</script>

<div class={cn('flex flex-col gap-4', className)}>
	{#if loading}
		<div
			role="status"
			class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
		>
			<div class="flex items-center gap-3">
				<Skeleton class="size-12 shrink-0 rounded-pill" />
				<div class="flex flex-1 flex-col gap-2">
					<Skeleton class="h-5 w-1/2" />
					<Skeleton class="h-4 w-1/3" />
				</div>
			</div>
			<Skeleton class="h-5 w-3/4" />
			<Skeleton class="h-4 w-full" />
			<Skeleton class="h-4 w-2/3" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.preHarvest.loading}</p>
		</div>
	{:else if error}
		<InlineBanner
			tone="danger"
			title={safetyCopy.preHarvest.errorTitle}
			description={error || safetyCopy.preHarvest.errorDetail}
			actionLabel={onRetry ? safetyCopy.common.retry : undefined}
			onAction={onRetry}
		/>
	{:else if result}
		<VerdictCard
			level={levelByOutcome[result.outcome]}
			label={safetyCopy.preHarvest.labels[result.outcome]}
			context={`${safetyCopy.preHarvest.context} · ${result.targetName}${
				result.productName ? ` · ${result.productName}` : ''
			}`}
			verdict={result.conclusion}
			criteria={result.criteria}
			ctaLabel={primary.label}
			onCta={primary.handler}
			secondaryCtaLabel={secondary.label}
			onSecondaryCta={secondary.handler}
			disabled={disabled}
		/>

		{#if showSensitive}
			<SensitiveGroupNotice
				adultsSafeAt={result.adultsSafeAt ?? result.safeAt}
				sensitiveSafeAt={result.sensitiveSafeAt}
				groups={result.sensitiveGroups}
			/>
		{/if}

		<div class="rounded-card border-[1.5px] border-card-border bg-white p-4">
			<DataCompletenessMeter value={result.completeness} />
		</div>

		{#if result.prepTip || result.outcome === 'caution'}
			<section class="flex flex-col gap-1.5 rounded-card border border-mint-200 bg-mint-50 p-3.5">
				<h3 class="m-0 text-15 font-semibold text-green-700">
					{safetyCopy.preHarvest.prepTipTitle}
				</h3>
				<p class="m-0 type-body text-ink">
					{result.prepTip ?? safetyCopy.preHarvest.washTip}
				</p>
			</section>
		{/if}

		{#if result.reasons && result.reasons.length > 0}
			<ul class="m-0 flex list-none flex-col gap-2 p-0">
				{#each result.reasons as reason, index (reason.id ?? `${reason.code}-${index}`)}
					<li class="rounded-block border border-card-border-soft bg-white p-3">
						<div class="flex flex-wrap items-center gap-1.5">
							<span class="rounded-md bg-surface-fill px-1.5 py-0.5 text-12 font-medium text-ink-2">
								{reason.code}
							</span>
							<span class="text-14 font-medium text-ink">{reason.label}</span>
						</div>
						{#if reason.remediation}
							<p class="m-0 mt-1 type-caption text-green-700">
								{safetyCopy.verdict.ruleRemediation} {reason.remediation}
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		<DisclaimerNote text={result.disclaimer ?? safetyCopy.preHarvest.disclaimerDefault} />
	{:else}
		<EmptyState
			title={safetyCopy.preHarvest.emptyTitle}
			description={safetyCopy.preHarvest.emptyDetail}
		/>
	{/if}
</div>
