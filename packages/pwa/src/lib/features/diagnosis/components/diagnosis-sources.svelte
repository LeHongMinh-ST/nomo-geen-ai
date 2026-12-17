<script lang="ts">
	import { Badge } from '#lib/components';
	import type { DiagnosisCaseResponse } from '#lib/kernel/api';
	import { diagnosisCopy } from '../constants';
	import { candidateSourceLabel, caseVersionSummary, confidencePercent, sortedCandidates } from '../model';

	interface Props {
		diagnosisCase: DiagnosisCaseResponse;
	}

	let { diagnosisCase }: Props = $props();

	const copy = diagnosisCopy.result;
	const candidates = $derived(sortedCandidates(diagnosisCase));
	const versionSummary = $derived(caseVersionSummary(diagnosisCase));
</script>

<section
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink"
	aria-label={copy.sourceTitle}
>
	<h2 class="type-card-title m-0 text-ink">{copy.sourceTitle}</h2>
	<ol class="m-0 flex list-none flex-col gap-2.5 p-0">
		{#each candidates as candidate (candidate.candidateId)}
			<li class="flex flex-col gap-0.5 border-b border-line-soft pb-2.5 last:border-b-0 last:pb-0">
				<div class="flex items-center justify-between gap-2">
					<span class="text-15 font-medium text-ink">#{candidate.rank} {candidate.label}</span>
					<Badge tone="info" compact>{confidencePercent(candidate.confidence)}%</Badge>
				</div>
				<span class="type-caption text-ink-2">{candidateSourceLabel(candidate)}</span>
				{#if candidate.observedSymptoms.length > 0}
					<span class="type-caption text-ink-2">{candidate.observedSymptoms.join(' · ')}</span>
				{/if}
			</li>
		{/each}
	</ol>
	<div class="rounded-block bg-surface-tint p-3">
		<p class="m-0 type-caption font-semibold text-ink-2">{copy.versionsTitle}</p>
		<p class="m-0 type-body text-ink">{versionSummary || copy.versionsEmpty}</p>
	</div>
</section>
