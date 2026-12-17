<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';
	import type { LabelProductData, UnknownProductVariant } from '../types';
	import LabelFactRow from './LabelFactRow.svelte';
	import UnknownProductNotice from './UnknownProductNotice.svelte';

	interface Props {
		result?: LabelProductData | null;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		minOcrConfidence?: number;
		onEdit?: () => void;
		onCheckBeforeSpray?: () => void;
		onRetake?: () => void;
		onRetry?: () => void;
		onReadAloud?: () => void;
		class?: string;
	}

	let {
		result,
		loading = false,
		error,
		disabled = false,
		minOcrConfidence = 70,
		onEdit,
		onCheckBeforeSpray,
		onRetake,
		onRetry,
		onReadAloud,
		class: className = ''
	}: Props = $props();

	const ocrConfidence = $derived.by(() => {
		if (result?.ocrConfidence === undefined || !Number.isFinite(result.ocrConfidence)) return null;
		return Math.round(Math.min(100, Math.max(0, result.ocrConfidence)));
	});
	const restricted = $derived(
		Boolean(result) &&
			(result?.legible === false ||
				result?.catalogMatched === false ||
				ocrConfidence === null ||
				(ocrConfidence !== null && ocrConfidence < minOcrConfidence))
	);
	const ocrBadgeLabel = $derived(
		result?.legible === false
			? cameraCopy.label.ocrUnclear
			: ocrConfidence !== null
				? cameraCopy.label.ocrConfidence(ocrConfidence)
				: cameraCopy.label.ocrUnclear
	);
	const noticeVariant = $derived.by<UnknownProductVariant>(() => {
		if (result?.catalogMatched === false) return 'no-catalog';
		if (result?.legible === false || ocrConfidence === null) return 'unclear';
		return 'low-confidence';
	});

	const coreFacts = $derived.by(() => {
		if (!result) return [];
		return [
			{
				key: 'activeIngredient',
				label: cameraCopy.label.facts.activeIngredient,
				value: result.activeIngredient,
				tone: 'default' as const
			},
			{
				key: 'concentration',
				label: cameraCopy.label.facts.concentration,
				value: result.concentration,
				tone: 'default' as const
			},
			{
				key: 'toxicityClass',
				label: cameraCopy.label.facts.toxicityClass,
				value: result.toxicityClass,
				tone: result.toxicityClass ? ('warn' as const) : ('default' as const)
			},
			{
				key: 'targets',
				label: cameraCopy.label.facts.targets,
				value: result.targets,
				tone: 'default' as const
			},
			{
				key: 'dosage',
				label: cameraCopy.label.facts.dosage,
				value: result.dosage,
				tone: 'default' as const
			},
			{
				key: 'withdrawalPeriod',
				label: cameraCopy.label.facts.withdrawalPeriod,
				value: result.withdrawalPeriod,
				tone: result.withdrawalPeriod ? ('warn' as const) : ('default' as const)
			},
			{
				key: 'animalWithdrawal',
				label: cameraCopy.label.facts.animalWithdrawal,
				value: result.animalWithdrawal,
				tone: result.animalWithdrawal ? ('warn' as const) : ('default' as const)
			},
			{
				key: 'beeFishToxicity',
				label: cameraCopy.label.facts.beeFishToxicity,
				value: result.beeFishToxicity,
				tone: result.beeFishToxicity ? ('danger' as const) : ('default' as const)
			},
			{
				key: 'protection',
				label: cameraCopy.label.facts.protection,
				value: result.protection,
				tone: 'default' as const
			},
			{
				key: 'expiryDate',
				label: cameraCopy.label.facts.expiryDate,
				value: result.expiryDate,
				tone: 'default' as const
			}
		];
	});

	const extraFacts = $derived.by(() => {
		if (!result) return [];
		const facts: { key: string; label: string; value?: string }[] = [];
		if (result.compatibleCrops) {
			facts.push({
				key: 'compatibleCrops',
				label: cameraCopy.label.facts.compatibleCrops,
				value: result.compatibleCrops
			});
		}
		if (result.incompatibleCrops) {
			facts.push({
				key: 'incompatibleCrops',
				label: cameraCopy.label.facts.incompatibleCrops,
				value: result.incompatibleCrops
			});
		}
		return facts;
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
				<Skeleton class="h-3 w-1/3" />
			</div>
		</div>
		<Skeleton class="h-16 w-full rounded-block" />
		<Skeleton class="h-16 w-full rounded-block" />
		<Skeleton class="h-16 w-full rounded-block" />
		<p class="m-0 type-caption text-ink-2">{cameraCopy.label.loading}</p>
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
			title={cameraCopy.label.errorTitle}
			description={error || cameraCopy.label.errorDetail}
		/>
		<div class="flex flex-col gap-2">
			{#if onRetry}
				<Button variant="primary" size="l" full disabled={disabled} onclick={onRetry}>
					{cameraCopy.label.retry}
				</Button>
			{/if}
			{#if onRetake}
				<Button variant="tonal-green" size="m" full disabled={disabled} onclick={onRetake}>
					{cameraCopy.label.retake}
				</Button>
			{/if}
		</div>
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
				<Icon name="vat-tu" size={22} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<span class="type-caption text-ink-2">{cameraCopy.label.title}</span>
				<h3 class="type-card-title m-0 text-ink">{result.productName}</h3>
				<div class="mt-1 flex flex-wrap items-center gap-2">
					{#if result.productType}
						<Badge tone="neutral" compact>{result.productType}</Badge>
					{/if}
					<Badge tone={restricted ? 'warn' : 'info'} compact>
						{ocrBadgeLabel}
					</Badge>
				</div>
			</div>
		</header>

		{#if onEdit || onReadAloud}
			<div class="flex flex-wrap gap-2">
				{#if onEdit}
					<Button variant="tonal-blue" size="m" disabled={disabled} onclick={onEdit}>
						<Icon name="gop-y" size={17} strokeWidth={1.75} />
						{cameraCopy.label.edit}
					</Button>
				{/if}
				{#if onReadAloud}
					<Button variant="tonal-green" size="m" disabled={disabled} onclick={onReadAloud}>
						<Icon name="giong-noi" size={17} strokeWidth={1.75} />
						{cameraCopy.label.readAloud}
					</Button>
				{/if}
			</div>
		{/if}

		{#if restricted}
			<UnknownProductNotice variant={noticeVariant} />
		{/if}

		<div class="flex flex-col gap-2">
			<LabelFactRow label={cameraCopy.label.facts.productName} value={result.productName} />
			<LabelFactRow label={cameraCopy.label.facts.productType} value={result.productType} />
			{#each coreFacts as fact (fact.key)}
				<LabelFactRow label={fact.label} value={fact.value} tone={fact.tone} />
			{/each}
			{#each extraFacts as fact (fact.key)}
				<LabelFactRow label={fact.label} value={fact.value} />
			{/each}
		</div>

		<section class="flex flex-col gap-1.5 rounded-block border border-mint-200 bg-mint-50 p-3">
			<h4 class="m-0 text-15 font-semibold text-green-700">
				{cameraCopy.label.explanationTitle}
			</h4>
			{#if result.plainExplanation}
				<p class="m-0 type-body text-ink">{result.plainExplanation}</p>
			{:else}
				<p class="m-0 type-caption text-ink-2">{cameraCopy.label.explanationEmpty}</p>
			{/if}
		</section>

		<div class="flex flex-col gap-2">
			{#if onCheckBeforeSpray}
				<Button
					variant="primary"
					size="l"
					full
					disabled={disabled}
					onclick={onCheckBeforeSpray}
				>
					{cameraCopy.label.checkBeforeSpray}
				</Button>
			{/if}
			{#if onRetake}
				<Button variant="tonal-green" size="m" full disabled={disabled} onclick={onRetake}>
					{cameraCopy.label.retake}
				</Button>
			{/if}
		</div>

		<p class="m-0 border-t border-line-soft pt-3 text-center type-caption text-ink-2">
			{result.disclaimer ?? cameraCopy.label.disclaimer}
		</p>
	</article>
{:else}
	<EmptyState
		title={cameraCopy.label.emptyTitle}
		description={cameraCopy.label.emptyDetail}
		actionLabel={onRetake ? cameraCopy.label.retake : undefined}
		onAction={onRetake}
		class={className}
	/>
{/if}
