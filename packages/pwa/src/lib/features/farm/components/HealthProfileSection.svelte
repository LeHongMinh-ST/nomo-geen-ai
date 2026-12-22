<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import HealthScoreGauge from '#lib/components/HealthScoreGauge.svelte';
	import type { DiagnosisHealthCase, DiagnosisHealthView } from '#lib/kernel/api';
	import { productionProfileCopy } from '../constants';
	import {
		type BadgeTone,
		formatDateTimeLabel,
		healthConfidenceScore,
		healthFeedbackLabel,
		healthOverview,
		healthRiskMeta,
		healthSelectedLabel,
		healthSeverityLabel,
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

	const bannerStyles: Record<BadgeTone, { bg: string; icon: string; text: string; path: string }> = {
		danger: { bg: '#FDECEA', icon: '#B42318', text: '#B42318', path: 'M12 6v7 M12 17.5h.01' },
		warn: { bg: '#FFF6E0', icon: '#B7791F', text: '#7A5200', path: 'M12 6v7 M12 17.5h.01' },
		info: { bg: '#F3F8FC', icon: '#0A6FC2', text: '#0A6FC2', path: 'M12 6.5h.01 M12 11v7' },
		safe: { bg: '#E4F5E8', icon: '#2E9E47', text: '#1B7A34', path: 'M20 6 9 17l-5-5' },
		neutral: { bg: '#F1F5F2', icon: '#5F6F66', text: '#10261A', path: 'M12 6.5h.01 M12 11v7' },
	};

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
	const overviewMeta = $derived(health ? healthOverview(health) : null);
	const banner = $derived(bannerStyles[overviewMeta?.tone ?? 'neutral']);
	const visibleCases = $derived.by(() => {
		const cases = health?.cases ?? [];
		if (!focusUnitId) return cases;
		return [...cases].sort(
			(a, b) => Number(b.unitId === focusUnitId) - Number(a.unitId === focusUnitId),
		);
	});
	const latestSubtitle = $derived.by(() => {
		const latest = health?.cases[0];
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

	function caseTitle(healthCase: DiagnosisHealthCase): string {
		return healthCase.caseId === health?.cases[0]?.caseId ? copy.recentTitle : copy.olderTitle;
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
		<div style="margin-top: 10px; padding: 12px; border-radius: 16px; background: {banner.bg}; display: flex; align-items: center; gap: 12px">
			<span
				style="width: 40px; height: 40px; border-radius: 999px; background: {banner.icon}; display: flex; align-items: center; justify-content: center; flex-shrink: 0"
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
					<path d={banner.path} />
				</svg>
			</span>
			<span style="display: flex; flex-direction: column; min-width: 0; flex: 1">
				<b style="font-size: 17px; font-weight: 600; color: {banner.text}">{overviewMeta?.title}</b>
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
		</div>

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
							size="sm"
						/>
					</div>
				{/if}

				{#if health.summary.totalCases > visibleCases.length}
					<p style="margin: 0; font-size: 13px; color: #5F6F66">{copy.shownCases(visibleCases.length)}</p>
				{/if}
				{#each visibleCases as healthCase (healthCase.caseId)}
					{@const status = healthStatusMeta(healthCase.status)}
					{@const isFocused = Boolean(focusUnitId && healthCase.unitId === focusUnitId)}
					<article
						style="display: flex; flex-direction: column; gap: 8px; border-radius: 16px; padding: 12px; background: {isFocused
							? '#E4F5E8'
							: '#F3F8FC'}"
						aria-label={caseTitle(healthCase)}
						aria-current={isFocused ? 'true' : undefined}
					>
						<header style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">
							<h4 style="margin: 0; flex: 1; font-size: 15px; font-weight: 600; color: #10261A">
								{caseTitle(healthCase)}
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
										{copy.severity}: {healthSeverityLabel(candidate.severity)}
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
