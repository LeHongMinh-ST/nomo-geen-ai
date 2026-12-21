<script lang="ts">
	import { Badge, Button, InlineBanner } from '#lib/components';
	import type { DiagnosisCaseResponse } from '#lib/kernel/api';
	import { diagnosisCopy } from '../constants';
	import {
		candidateSourceLabel,
		caseVersionSummary,
		confidencePercent,
		sortedCandidates,
	} from '../model';

	interface Props {
		diagnosisCase: DiagnosisCaseResponse;
		selectingCandidateId?: string | null;
		selectError?: string;
		onSelect?: (candidateId: string) => void;
		onRetrySelect?: () => void;
	}

	let {
		diagnosisCase,
		selectingCandidateId = null,
		selectError = '',
		onSelect,
		onRetrySelect,
	}: Props = $props();

	const copy = diagnosisCopy.result;
	const candidates = $derived(sortedCandidates(diagnosisCase));
	const versionSummary = $derived(caseVersionSummary(diagnosisCase));
	const selectedCandidateId = $derived(diagnosisCase.selectedCandidateId ?? '');
	const selectBusy = $derived(Boolean(selectingCandidateId));
</script>

<section
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink"
	aria-label={copy.sourceTitle}
>
	<h2 class="type-card-title m-0 text-ink">{copy.sourceTitle}</h2>
	<ol class="m-0 flex list-none flex-col gap-2.5 p-0">
		{#each candidates as candidate (candidate.candidateId)}
			{@const selected = candidate.candidateId === selectedCandidateId}
			{@const selecting = candidate.candidateId === selectingCandidateId}
			<li class="flex flex-col gap-2 border-b border-line-soft pb-2.5 last:border-b-0 last:pb-0">
				<div class="flex flex-col gap-0.5">
					<div class="flex items-center justify-between gap-2">
						<span class="text-15 font-medium text-ink">
							#{candidate.rank} {candidate.label}
						</span>
						<div class="flex items-center gap-1.5">
							{#if selected}
								<Badge tone="safe" compact>{copy.selectedCandidate}</Badge>
							{/if}
							<Badge tone="info" compact>{confidencePercent(candidate.confidence)}%</Badge>
						</div>
					</div>
					<span class="type-caption text-ink-2">{candidateSourceLabel(candidate)}</span>
					{#if candidate.observedSymptoms.length > 0}
						<span class="type-caption text-ink-2">{candidate.observedSymptoms.join(' · ')}</span>
					{/if}
				</div>
				{#if onSelect}
					<Button
						variant={selected ? 'primary' : 'tonal-green'}
						size="m"
						full
						loading={selecting}
						disabled={selectBusy || selected}
						onclick={() => onSelect(candidate.candidateId)}
					>
						{selecting
							? copy.selectingCandidate
							: selected
								? copy.selectedCandidate
								: copy.selectCandidate}
					</Button>
				{/if}
			</li>
		{/each}
	</ol>
	{#if selectError}
		<InlineBanner
			tone="danger"
			title={copy.selectCandidateErrorTitle}
			description={selectError}
			actionLabel={onRetrySelect ? diagnosisCopy.caseError.retry : undefined}
			onAction={onRetrySelect}
		/>
	{/if}
	<div class="rounded-block bg-surface-tint p-3">
		<p class="m-0 type-caption font-semibold text-ink-2">{copy.versionsTitle}</p>
		<p class="m-0 type-body text-ink">{versionSummary || copy.versionsEmpty}</p>
	</div>
</section>
