<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { DiagnosisResult, DiagnosisSeverity } from '../types';
	import IpmPlanList from './IpmPlanList.svelte';
	import PossibilityList from './PossibilityList.svelte';

	interface Props {
		result?: DiagnosisResult | null;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		saving?: boolean;
		saved?: boolean;
		onRetry?: () => void;
		onCheckBeforeSpray?: () => void;
		onSaveLog?: () => void;
		onAskExpert?: () => void;
		onRetake?: () => void;
		onUndo?: () => void;
		class?: string;
	}

	let {
		result,
		loading = false,
		error,
		disabled = false,
		saving = false,
		saved = false,
		onRetry,
		onCheckBeforeSpray,
		onSaveLog,
		onAskExpert,
		onRetake,
		onUndo,
		class: className = ''
	}: Props = $props();

	const severityTone: Record<DiagnosisSeverity, 'safe' | 'warn' | 'danger'> = {
		low: 'safe',
		medium: 'warn',
		high: 'danger'
	};
	const busy = $derived(disabled || saving || loading);

	const confidence = $derived.by(() => {
		if (!result) return 0;
		const value = Number.isFinite(result.confidence) ? result.confidence : 0;
		return Math.round(Math.min(100, Math.max(0, value)));
	});
</script>

{#if loading}
	<article
		aria-busy="true"
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<div class="flex items-center gap-3" role="status">
			<Skeleton class="size-11 shrink-0 rounded-pill" />
			<div class="flex flex-1 flex-col gap-1.5">
				<Skeleton class="h-4 w-2/3" />
				<Skeleton class="h-3 w-1/2" />
			</div>
		</div>
		<Skeleton class="h-40 w-full rounded-thumb-lg" />
		<Skeleton class="h-4 w-full" />
		<Skeleton class="h-4 w-3/4" />
		<p class="m-0 type-caption text-ink-2">{cameraCopy.diagnosis.loading}</p>
	</article>
{:else if error}
	<article
		class={cn(
			'flex flex-col gap-3 rounded-card border-[1.5px] border-red-border bg-white p-4 text-ink',
			className
		)}
	>
		<InlineBanner
			tone="danger"
			title={cameraCopy.diagnosis.errorTitle}
			description={error || cameraCopy.diagnosis.errorDetail}
		/>
		{#if onRetry}
			<Button variant="primary" size="l" full disabled={disabled} onclick={onRetry}>
				{cameraCopy.common.retry}
			</Button>
		{/if}
	</article>
{:else if result}
	<article
		class={cn(
			'flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
			className
		)}
	>
		<header class="flex items-start gap-3">
			<span
				class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-green-700"
			>
				<Icon name="sau-benh" size={22} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<span class="type-caption text-ink-2">{cameraCopy.diagnosis.title}</span>
				<h3 class="type-card-title m-0 text-ink">{result.name}</h3>
				{#if result.scientificName}
					<p class="m-0 type-caption italic text-ink-2">{result.scientificName}</p>
				{/if}
				<div class="mt-1 flex flex-wrap items-center gap-2">
					<Badge tone="info" compact>
						{cameraCopy.diagnosis.confidence(confidence)}
					</Badge>
					<Badge tone={severityTone[result.severity]} compact>
						{cameraCopy.diagnosis.severity[result.severity]}
					</Badge>
				</div>
			</div>
		</header>

		{#if result.imageUrl}
			<img
				src={result.imageUrl}
				alt={result.imageAlt ?? cameraCopy.diagnosis.imageAlt}
				class="h-44 w-full rounded-thumb-lg object-cover"
			/>
		{/if}

		<div class="flex flex-col gap-1 rounded-block bg-surface-tint p-3">
			<span class="type-caption text-ink-2">{cameraCopy.diagnosis.severityLabel}</span>
			<span class="text-15 font-semibold text-ink">
				{cameraCopy.diagnosis.severity[result.severity]}
			</span>
			{#if result.spreadSpeed}
				<span class="type-caption text-ink-2">
					{cameraCopy.diagnosis.spreadLabel}: {result.spreadSpeed}
				</span>
			{/if}
		</div>

		{#if result.lowConfidence}
			<InlineBanner
				tone="warn"
				title={cameraCopy.diagnosis.lowConfidenceTitle}
				description={cameraCopy.diagnosis.lowConfidenceDetail}
			/>
		{/if}

		{#if result.symptoms.length}
			<section class="flex flex-col gap-2">
				<h4 class="m-0 text-15 font-semibold text-ink">{cameraCopy.diagnosis.symptomsTitle}</h4>
				<ul class="m-0 flex list-none flex-col gap-1.5 p-0">
					{#each result.symptoms as symptom, index (`symptom-${index}-${symptom}`)}
						<li class="flex items-start gap-2 type-body text-ink">
							<span
								class="mt-2 size-1.5 shrink-0 rounded-pill bg-green-action"
								aria-hidden="true"
							></span>
							<span>{symptom}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<PossibilityList
			items={result.possibilities ?? []}
			excludeName={result.name}
		/>

		<IpmPlanList measures={result.measures} />

		{#if saved}
			<InlineBanner
				tone="safe"
				title={cameraCopy.diagnosis.savedTitle}
				description={cameraCopy.diagnosis.savedDetail}
				actionLabel={onUndo ? cameraCopy.diagnosis.undo : undefined}
				onAction={onUndo}
			/>
		{/if}

		{#if onCheckBeforeSpray || onSaveLog || onAskExpert || onRetake}
			<div class="flex flex-col gap-2">
				{#if onCheckBeforeSpray}
					<Button
						variant="primary"
						size="l"
						full
						disabled={busy}
						onclick={onCheckBeforeSpray}
					>
						{cameraCopy.diagnosis.primaryAction}
					</Button>
				{/if}
				{#if onSaveLog && !saved}
					<Button
						variant="tonal-green"
						size="m"
						full
						loading={saving}
						disabled={busy}
						onclick={onSaveLog}
					>
						{saving ? cameraCopy.diagnosis.saving : cameraCopy.diagnosis.saveLog}
					</Button>
				{/if}
				<div class="grid grid-cols-2 gap-2">
					{#if onAskExpert}
						<Button variant="tonal-blue" size="m" full disabled={busy} onclick={onAskExpert}>
							{cameraCopy.diagnosis.askExpert}
						</Button>
					{/if}
					{#if onRetake}
						<Button variant="tonal-green" size="m" full disabled={busy} onclick={onRetake}>
							{cameraCopy.diagnosis.retake}
						</Button>
					{/if}
				</div>
			</div>
		{/if}

		<p class="m-0 border-t border-line-soft pt-3 text-center type-caption text-ink-2">
			{result.disclaimer ?? cameraCopy.diagnosis.disclaimer}
		</p>
	</article>
{:else}
	<EmptyState
		title={cameraCopy.diagnosis.emptyTitle}
		description={cameraCopy.diagnosis.emptyDetail}
		actionLabel={onRetake ? cameraCopy.diagnosis.retake : undefined}
		onAction={onRetake}
		class={className}
	/>
{/if}
