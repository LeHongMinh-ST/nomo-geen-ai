<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import type { DiagnosisHealthCase, DiagnosisHealthView } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		formatDateTimeLabel,
		healthConfidenceScore,
		healthFeedbackLabel,
		healthRiskMeta,
		healthSelectedLabel,
		healthStatusMeta,
		healthWarningLabel,
	} from '../profile-model';

	interface Props {
		health?: DiagnosisHealthView;
		focusUnitId?: string;
	}

	let { health, focusUnitId = '' }: Props = $props();

	const copy = productionProfileCopy.health;

	const statusCountKeys = ['ANALYZING', 'COMPLETED', 'NEEDS_RETAKE', 'FAILED'] as const;
	const statusCounts = $derived(
		statusCountKeys.map((status) => ({
			status,
			label: copy.statusCountLabels[status],
			count: health?.summary.statusCounts?.[status] ?? 0,
		})),
	);
	const confidenceScore = $derived(healthConfidenceScore(health));
	const risk = $derived(healthRiskMeta(health?.summary.riskLevel ?? 'NONE'));
	const visibleCases = $derived.by(() => {
		const cases = health?.cases ?? [];
		if (!focusUnitId) return cases;
		return [...cases].sort(
			(a, b) => Number(b.unitId === focusUnitId) - Number(a.unitId === focusUnitId),
		);
	});

	function formatConfidence(value: number | null | undefined): string {
		if (typeof value !== 'number') return productionProfileCopy.garden.notUpdated;
		return `${Math.round(value * 100)}%`;
	}

	function caseTitle(healthCase: DiagnosisHealthCase, index: number): string {
		if (index === 0) return copy.recentTitle;
		return `${copy.recentTitle} ${index + 1}`;
	}
</script>

<section class="flex flex-col gap-3" aria-labelledby="farm-health-heading">
	<div class="flex items-center gap-2.5">
		<span
			class="flex size-10 shrink-0 items-center justify-center rounded-icon-tile border border-divider bg-mint-50 text-green-700"
		>
			<Icon name="sau-benh" size={21} strokeWidth={1.75} />
		</span>
		<h2 id="farm-health-heading" class="type-section m-0 text-ink">
			{productionProfileCopy.sections.health}
		</h2>
	</div>

	{#if !health}
		<div class="rounded-card border-[1.5px] border-card-border bg-white p-4">
			<EmptyState title={copy.notAvailable} description={productionProfileCopy.errorDetail} />
		</div>
	{:else if !health.available}
		<div class="rounded-card border-[1.5px] border-card-border bg-white p-4">
			<EmptyState title={copy.notAvailable} description={productionProfileCopy.errorDetail} />
		</div>
	{:else}
		<div class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4">
			<div class="flex flex-wrap items-center gap-2">
				<h3 class="type-card-title m-0 flex-1 text-ink">{copy.summaryTitle}</h3>
				<Badge tone={risk.tone} compact>{risk.label}</Badge>
			</div>

			{#if confidenceScore !== null}
				<div class="flex justify-center rounded-block border border-line-soft bg-surface-tint p-2">
					<HealthScoreGauge
						score={confidenceScore}
						label={copy.confidenceGaugeLabel}
						source={copy.confidenceGaugeSource}
						size="sm"
					/>
				</div>
			{/if}

			<dl class="m-0 grid grid-cols-2 gap-2">
				<div class="flex flex-col gap-0.5 rounded-block border border-line-soft bg-surface-tint p-2.5">
					<dt class="type-caption text-ink-2">{copy.totalCases}</dt>
					<dd class="m-0 text-18 font-semibold text-ink">{health.summary.totalCases}</dd>
				</div>
				<div class="flex flex-col gap-0.5 rounded-block border border-line-soft bg-surface-tint p-2.5">
					<dt class="type-caption text-ink-2">{copy.latest}</dt>
					<dd class="m-0 text-15 font-medium text-ink">
						{#if health.summary.latestStatus}
							{healthStatusMeta(health.summary.latestStatus).label}
						{:else}
							{copy.emptyTitle}
						{/if}
					</dd>
				</div>
				{#each statusCounts as item (item.status)}
					<div class="flex flex-col gap-0.5 rounded-block border border-line-soft bg-surface-tint p-2.5">
						<dt class="type-caption text-ink-2">{item.label}</dt>
						<dd class="m-0 text-16 font-semibold text-ink">{item.count}</dd>
					</div>
				{/each}
			</dl>

			{#if health.summary.warnings.length > 0}
				<div class="flex flex-col gap-2">
					{#each health.summary.warnings as warning (warning)}
						<InlineBanner tone="warn" description={healthWarningLabel(warning)} />
					{/each}
				</div>
			{/if}

			{#if visibleCases.length === 0}
				<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
			{:else}
				<div class="flex flex-col gap-3">
					{#each visibleCases as healthCase, index (healthCase.caseId)}
						{@const status = healthStatusMeta(healthCase.status)}
						{@const isFocused = Boolean(focusUnitId && healthCase.unitId === focusUnitId)}
						<article
							class="flex flex-col gap-2 rounded-block border p-3 {isFocused
								? 'border-green-action bg-mint-50'
								: 'border-line-soft bg-surface-tint'}"
							aria-label={caseTitle(healthCase, index)}
							aria-current={isFocused ? 'true' : undefined}
						>
							<header class="flex flex-wrap items-center gap-2">
								<h4 class="m-0 flex-1 text-15 font-semibold text-ink">
									{caseTitle(healthCase, index)}
								</h4>
								<Badge tone={status.tone} compact>{status.label}</Badge>
							</header>
							<span class="type-caption text-ink-2">
								{formatDateTimeLabel(healthCase.createdAt)}
								{#if healthCase.completedAt}
									· {formatDateTimeLabel(healthCase.completedAt)}
								{/if}
							</span>

							{#if healthCase.primaryCandidate}
								{@const candidate = healthCase.primaryCandidate}
								<div class="flex flex-col gap-1 rounded-block border border-line-soft bg-white p-2.5">
									<span class="type-caption text-ink-2">{copy.candidateLabel}</span>
									<span class="text-15 font-semibold text-ink">{candidate.label}</span>
									<div class="flex flex-wrap gap-x-3 gap-y-1 type-caption text-ink-2">
										<span>{copy.confidence}: {formatConfidence(candidate.confidence)}</span>
										<span>{copy.severity}: {candidate.severity ?? productionProfileCopy.garden.notUpdated}</span>
										<span>{copy.selectedLabel}: {healthSelectedLabel(healthCase)}</span>
									</div>
									{#if candidate.observedSymptoms.length > 0}
										<span class="type-caption text-ink-2">
											{copy.symptoms}: {candidate.observedSymptoms.join(', ')}
										</span>
									{/if}
									<span class="type-caption text-ink-2">
										{candidate.chemicalAllowed ? 'Cho phép dùng hóa chất' : 'Ưu tiên không hóa chất'}
									</span>
								</div>
							{:else}
								<span class="type-caption text-ink-2">{copy.noCandidate}</span>
							{/if}

							<div class="flex flex-col gap-1 rounded-block border border-line-soft bg-white p-2.5">
								<span class="type-caption text-ink-2">{copy.feedback}</span>
								{#if healthCase.feedback}
									<span class="text-15 font-medium text-ink">
										{healthFeedbackLabel(healthCase.feedback.rating)}
									</span>
									{#if healthCase.feedback.actualResult}
										<span class="type-caption text-ink-2">
											{copy.actualResult}: {healthCase.feedback.actualResult}
										</span>
									{/if}
									{#if healthCase.feedback.note}
										<span class="type-caption text-ink-2">{healthCase.feedback.note}</span>
									{/if}
									<span class="type-caption text-ink-2">
										{formatDateTimeLabel(healthCase.feedback.createdAt)}
									</span>
								{:else}
									<span class="type-caption text-ink-2">{copy.noFeedback}</span>
								{/if}
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</section>
