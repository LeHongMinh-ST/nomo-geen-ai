<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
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
	import ProfileContextNote from './ProfileContextNote.svelte';
	import ProfileSectionHeader from './ProfileSectionHeader.svelte';

	interface Props {
		health?: DiagnosisHealthView;
		focusUnitId?: string;
		number?: number;
		contextLabel?: string;
	}

	let { health, focusUnitId = '', number = 5, contextLabel }: Props = $props();

	const copy = productionProfileCopy.health;
	const overview = productionProfileCopy.overview;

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
	const latestStatusLabel = $derived(
		health?.summary.latestStatus
			? healthStatusMeta(health.summary.latestStatus).label
			: copy.emptyTitle,
	);
	const healthTitle = $derived(
		health?.summary.riskLevel === 'HIGH'
			? 'Cần xử lý sớm'
			: health?.summary.riskLevel === 'MEDIUM'
				? 'Cần theo dõi thêm'
				: 'Cây phát triển tốt',
	);
	const visibleCases = $derived.by(() => {
		const cases = health?.cases ?? [];
		if (!focusUnitId) return cases;
		return [...cases].sort(
			(a, b) => Number(b.unitId === focusUnitId) - Number(a.unitId === focusUnitId),
		);
	});
	const latestSubtitle = $derived.by(() => {
		const latest = visibleCases[0];
		const date = health?.summary.latestAt ? formatDateTimeLabel(health.summary.latestAt) : '';
		if (latest?.primaryCandidate?.label) {
			return `Lần quét gần nhất ${date} · ${latest.primaryCandidate.label}`;
		}
		if (health?.summary.totalCases) {
			return `${copy.totalCases}: ${health.summary.totalCases} · ${copy.latest}: ${latestStatusLabel}`;
		}
		return copy.emptyDescription;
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

<section
	aria-labelledby="farm-health-heading"
	style="margin: 14px 16px 0; padding: 16px; background: #FFFFFF; border-radius: 22px; box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
>
	<ProfileSectionHeader
		id="farm-health-heading"
		{number}
		title={productionProfileCopy.sections.health}
	>
		<a
			href="/history"
			style="height: 36px; padding: 0 12px; border-radius: 999px; background: #F3FAF4; color: #1B7A34; font-size: 14px; font-weight: 500; display: flex; align-items: center; text-decoration: none; white-space: nowrap; box-sizing: border-box"
		>
			{overview.historyAction}
		</a>
	</ProfileSectionHeader>

	{#if !health?.available}
		<div style="margin-top: 8px">
			<EmptyState title={copy.notAvailable} description={productionProfileCopy.errorDetail} />
		</div>
	{:else}
		<div style="margin-top: 10px; padding: 12px; border-radius: 16px; background: #E4F5E8; display: flex; align-items: center; gap: 12px">
			<span
				style="width: 40px; height: 40px; border-radius: 999px; background: #2E9E47; display: flex; align-items: center; justify-content: center; flex-shrink: 0"
			>
				<svg
					aria-hidden="true"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="#FFFFFF"
					stroke-width="3"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M20 6 9 17l-5-5" />
				</svg>
			</span>
			<span style="display: flex; flex-direction: column; min-width: 0; flex: 1">
				<b style="font-size: 17px; font-weight: 600; color: #1B7A34">{healthTitle}</b>
				<span style="font-size: 13px; color: #3F5560">{latestSubtitle}</span>
			</span>
			{#if health.summary.riskLevel !== 'NONE'}
				<span
					style="height: 26px; padding: 0 10px; border-radius: 999px; background: #FFFFFF; color: {health?.summary
						.riskLevel === 'HIGH'
						? '#B42318'
						: '#7A5200'}; font-size: 13px; font-weight: 600; display: flex; align-items: center; flex-shrink: 0"
				>
					{risk.label}
				</span>
			{/if}
		</div>

		<div style="margin-top: 6px">
			{#each health.summary.warnings as warning (warning)}
				<div
					style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid #EEF3EF; font-size: 15px"
				>
					<span>{healthWarningLabel(warning)}</span>
					<span
						style="height: 26px; padding: 0 10px; border-radius: 999px; background: #FFF6E0; color: #7A5200; font-size: 13px; font-weight: 600; display: flex; align-items: center; flex-shrink: 0"
					>
						Cần chú ý
					</span>
				</div>
			{/each}
			{#if health.summary.warnings.length === 0}
				<div
					style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 0; font-size: 15px"
				>
					<span>{copy.riskLabels.NONE}</span>
					<span
						style="height: 26px; padding: 0 10px; border-radius: 999px; background: #E4F5E8; color: #1B7A34; font-size: 13px; font-weight: 600; display: flex; align-items: center"
					>
						An toàn
					</span>
				</div>
			{/if}
		</div>

		{#if visibleCases.length === 0}
			<div style="margin-top: 8px">
				<EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
			</div>
		{/if}

		<details style="margin-top: 10px">
			<summary
				style="cursor: pointer; font-size: 14px; font-weight: 500; color: #1B7A34; min-height: 32px; display: flex; align-items: center"
			>
				Chi tiết ca chẩn đoán
			</summary>
			<div style="margin-top: 8px; display: flex; flex-direction: column; gap: 10px">
				<dl style="margin: 0">
					<div
						style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid #EEF3EF; font-size: 15px"
					>
						<dt style="color: #5F6F66">{copy.totalCases}</dt>
						<dd style="margin: 0; font-weight: 600; color: #10261A">{health.summary.totalCases}</dd>
					</div>
					<div
						style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid #EEF3EF; font-size: 15px"
					>
						<dt style="color: #5F6F66">{copy.latest}</dt>
						<dd style="margin: 0; font-weight: 600; color: #10261A">{latestStatusLabel}</dd>
					</div>
					{#each statusCounts as item (item.status)}
						<div
							style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid #EEF3EF; font-size: 15px"
						>
							<dt style="color: #5F6F66">{item.label}</dt>
							<dd style="margin: 0; font-weight: 600; color: #10261A">{item.count}</dd>
						</div>
					{/each}
				</dl>

				{#if confidenceScore !== null}
					<div
						style="display: flex; justify-content: center; border-radius: 14px; background: #F3FAF4; padding: 10px"
					>
						<HealthScoreGauge
							score={confidenceScore}
							label={copy.confidenceGaugeLabel}
							source={copy.confidenceGaugeSource}
							size="sm"
						/>
					</div>
				{/if}

				{#each visibleCases as healthCase, index (healthCase.caseId)}
					{@const status = healthStatusMeta(healthCase.status)}
					{@const isFocused = Boolean(focusUnitId && healthCase.unitId === focusUnitId)}
					<article
						style="display: flex; flex-direction: column; gap: 8px; border-radius: 16px; padding: 12px; background: {isFocused
							? '#E4F5E8'
							: '#F3F8FC'}"
						aria-label={caseTitle(healthCase, index)}
						aria-current={isFocused ? 'true' : undefined}
					>
						<header style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">
							<h4 style="margin: 0; flex: 1; font-size: 15px; font-weight: 600; color: #10261A">
								{caseTitle(healthCase, index)}
							</h4>
							<Badge tone={status.tone} compact>{status.label}</Badge>
						</header>
						<span style="font-size: 13px; color: #5F6F66">
							{formatDateTimeLabel(healthCase.createdAt)}
							{#if healthCase.completedAt}
								· {formatDateTimeLabel(healthCase.completedAt)}
							{/if}
						</span>
						{#if healthCase.primaryCandidate}
							{@const candidate = healthCase.primaryCandidate}
							<div
								style="display: flex; flex-direction: column; gap: 4px; border-radius: 14px; background: #FFFFFF; padding: 10px"
							>
								<span style="font-size: 13px; color: #5F6F66">{copy.candidateLabel}</span>
								<span style="font-size: 15px; font-weight: 600; color: #10261A">{candidate.label}</span>
								<div
									style="display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 13px; color: #5F6F66"
								>
									<span>{copy.confidence}: {formatConfidence(candidate.confidence)}</span>
									<span>
										{copy.severity}: {candidate.severity ?? productionProfileCopy.garden.notUpdated}
									</span>
									<span>{copy.selectedLabel}: {healthSelectedLabel(healthCase)}</span>
								</div>
								{#if candidate.observedSymptoms.length > 0}
									<span style="font-size: 13px; color: #5F6F66">
										{copy.symptoms}: {candidate.observedSymptoms.join(', ')}
									</span>
								{/if}
								<span style="font-size: 13px; color: #5F6F66">
									{candidate.chemicalAllowed ? 'Cho phép dùng hóa chất' : 'Ưu tiên không hóa chất'}
								</span>
							</div>
						{:else}
							<span style="font-size: 13px; color: #5F6F66">{copy.noCandidate}</span>
						{/if}
						<div
							style="display: flex; flex-direction: column; gap: 4px; border-radius: 14px; background: #FFFFFF; padding: 10px"
						>
							<span style="font-size: 13px; color: #5F6F66">{copy.feedback}</span>
							{#if healthCase.feedback}
								<span style="font-size: 15px; font-weight: 500; color: #10261A">
									{healthFeedbackLabel(healthCase.feedback.rating)}
								</span>
								{#if healthCase.feedback.actualResult}
									<span style="font-size: 13px; color: #5F6F66">
										{copy.actualResult}: {healthCase.feedback.actualResult}
									</span>
								{/if}
								{#if healthCase.feedback.note}
									<span style="font-size: 13px; color: #5F6F66">{healthCase.feedback.note}</span>
								{/if}
								<span style="font-size: 13px; color: #5F6F66">
									{formatDateTimeLabel(healthCase.feedback.createdAt)}
								</span>
							{:else}
								<span style="font-size: 13px; color: #5F6F66">{copy.noFeedback}</span>
							{/if}
						</div>
					</article>
				{/each}
			</div>
		</details>

		<ProfileContextNote label={contextLabel} />
	{/if}
</section>
