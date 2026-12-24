<script lang="ts">
	import { Button, ButtonLink, Icon, InlineBanner, ProgressBar } from '#lib/components';
	import {
		confidencePercent,
		DiagnosisRetakeNotice,
		diagnosisCopy,
	} from '#lib/features/diagnosis';
	import { aiCenterCopy } from '../ai-center-constants';
	import type { AssistantTurn } from '../assistant-conversation';
	import { diagnosisViewFromTurn } from '../diagnosis-in-conversation';

	interface Props {
		turn: AssistantTurn;
		onRetake: () => void;
		onOpenCase: (caseId: string) => void;
		onRetry: (turnId: string) => void;
		onDiscard: (turnId: string) => void;
	}

	let { turn, onRetake, onOpenCase, onRetry, onDiscard }: Props = $props();

	const copy = aiCenterCopy.diagnosis;
	const state = $derived(turn.diagnosis);
	const view = $derived(state ? diagnosisViewFromTurn(state) : null);
</script>

{#if state}
	{#if state.phase === 'UPLOADING' || state.phase === 'ANALYZING'}
		<article
			class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
			role="status"
			aria-live="polite"
		>
			<div class="flex items-center gap-3">
				<span
					class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-green-700"
					aria-hidden="true"
				>
					<Icon name="sau-benh" size={20} strokeWidth={1.75} />
				</span>
				<div class="flex min-w-0 flex-1 flex-col gap-0.5">
					<span class="type-caption text-ink-2">{copy.processingTitle}</span>
					<span class="type-body text-ink">
						{state.phase === 'UPLOADING'
							? diagnosisCopy.processing.uploading
							: diagnosisCopy.processing.analyzing}
					</span>
				</div>
			</div>
		</article>
	{:else if state.phase === 'QUEUED' && state.errorCode === 'QUOTA_EXCEEDED'}
		<article
			class="flex flex-col gap-2 rounded-card border-[1.5px] border-red-border bg-white p-4"
		>
			<InlineBanner
				tone="danger"
				title={diagnosisCopy.quota.title}
				description={state.error ?? diagnosisCopy.failed.defaultDetail}
			/>
			<div class="flex flex-wrap gap-2">
				<ButtonLink href="/profile/plan" variant="primary" size="m">
					{diagnosisCopy.quota.viewPlans}
				</ButtonLink>
				<Button variant="tonal-green" size="m" onclick={() => onRetry(turn.id)}>
					{diagnosisCopy.quota.retry}
				</Button>
				<Button variant="tonal-green" size="m" onclick={() => onDiscard(turn.id)}>
					{copy.discard}
				</Button>
			</div>
		</article>
	{:else if state.phase === 'QUEUED'}
		<article
			class="flex flex-col gap-2 rounded-card border-[1.5px] border-orange-border bg-orange-50 p-4"
		>
			<InlineBanner
				tone="warn"
				title={diagnosisCopy.offline.waiting}
				description={diagnosisCopy.offline.detail}
			/>
			{#if state.error}
				<p class="m-0 type-caption text-ink-2">{state.error}</p>
			{/if}
			<div class="flex flex-wrap gap-2">
				<Button variant="primary" size="m" onclick={() => onRetry(turn.id)}>
					{copy.retry}
				</Button>
				<Button variant="tonal-green" size="m" onclick={() => onDiscard(turn.id)}>
					{copy.discard}
				</Button>
			</div>
		</article>
	{:else if state.phase === 'NEEDS_RETAKE' && view}
		<DiagnosisRetakeNotice retake={view.retake}>
			{#snippet actions()}
				<div class="flex flex-wrap gap-2">
					<Button variant="primary" size="m" onclick={onRetake}>
						{view.retake.button}
					</Button>
					<Button variant="tonal-green" size="m" onclick={() => onOpenCase(state.caseId ?? '')}>
						{copy.openCase}
					</Button>
				</div>
			{/snippet}
		</DiagnosisRetakeNotice>
	{:else if state.phase === 'FAILED'}
		<article
			class="flex flex-col gap-2 rounded-card border-[1.5px] border-red-border bg-white p-4"
		>
			<InlineBanner
				tone="danger"
				title={diagnosisCopy.failed.title}
				description={state.error ?? diagnosisCopy.failed.defaultDetail}
			/>
			<div class="flex flex-wrap gap-2">
				{#if state.errorCode !== 'AI_DAILY_LIMIT'}
					{#if state.retryable}
						<Button variant="primary" size="m" onclick={() => onRetry(turn.id)}>
							{copy.retry}
						</Button>
					{:else}
						<Button variant="primary" size="m" onclick={onRetake}>
							{diagnosisCopy.retake.retakeButton}
						</Button>
					{/if}
				{/if}
				{#if state.caseId}
					<Button variant="tonal-green" size="m" onclick={() => onOpenCase(state.caseId ?? '')}>
						{copy.openCase}
					</Button>
				{/if}
			</div>
		</article>
	{:else if state.phase === 'COMPLETED' && view?.top}
		<article
			class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink"
		>
			<header class="flex items-start gap-3">
				<span
					class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-mint-100 text-green-700"
					aria-hidden="true"
				>
					<Icon name="sau-benh" size={22} strokeWidth={1.75} />
				</span>
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					<span class="type-caption text-ink-2">{copy.resultTitle}</span>
					<h3 class="type-card-title m-0 text-ink">{view.topLabel}</h3>
				</div>
			</header>

			<ProgressBar
				label={copy.confidenceLabel}
				value={view.topConfidence}
				showValue
				size="sm"
				tone={view.topConfidence >= 75 ? 'green' : 'yellow'}
			/>

			{#if view.top.observedSymptoms.length > 0}
				<section class="flex flex-col gap-1">
					<h4 class="type-caption m-0 font-semibold text-ink-2">{copy.observedSymptomsLabel}</h4>
					<ul class="type-body m-0 list-disc pl-5 marker:text-green-700">
						{#each view.top.observedSymptoms as symptom, index (index)}
							<li class="first-letter:uppercase">{symptom}</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if view.others.length > 0}
				<section class="flex flex-col gap-1">
					<h4 class="type-caption m-0 font-semibold text-ink-2">{copy.othersLabel}</h4>
					<ul class="type-body m-0 flex list-none flex-col gap-1 p-0">
						{#each view.others as candidate (candidate.candidateId)}
							<li class="flex items-baseline justify-between gap-3">
								<span class="min-w-0">{candidate.label || copy.unknownLabel}</span>
								<span class="shrink-0 text-ink-2">{confidencePercent(candidate.confidence)}%</span>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<p class="type-caption m-0 border-t border-card-border pt-3 text-ink-2">{view.disclaimer}</p>

			<div class="flex flex-wrap gap-2">
				<Button variant="tonal-green" size="m" onclick={() => onOpenCase(state.caseId ?? '')}>
					{copy.openCase}
				</Button>
			</div>
		</article>
	{:else if state.phase === 'ERROR' && state.errorCode === 'QUOTA_EXCEEDED'}
		<article
			class="flex flex-col gap-2 rounded-card border-[1.5px] border-red-border bg-white p-4"
		>
			<InlineBanner
				tone="danger"
				title={diagnosisCopy.quota.title}
				description={state.error ?? diagnosisCopy.failed.defaultDetail}
			/>
			<div class="flex flex-wrap gap-2">
				<ButtonLink href="/profile/plan" variant="primary" size="m">
					{diagnosisCopy.quota.viewPlans}
				</ButtonLink>
			</div>
		</article>
	{:else if state.phase === 'ERROR' && state.errorCode === 'AI_DAILY_LIMIT'}
		<article
			class="flex flex-col gap-2 rounded-card border-[1.5px] border-red-border bg-white p-4"
		>
			<InlineBanner
				tone="danger"
				title={diagnosisCopy.failed.title}
				description={state.error ?? diagnosisCopy.failed.defaultDetail}
			/>
		</article>
	{:else if state.phase === 'ERROR' || state.phase === 'COMPLETED'}
		<article
			class="flex flex-col gap-2 rounded-card border-[1.5px] border-red-border bg-white p-4"
		>
			<InlineBanner
				tone="danger"
				title={state.phase === 'COMPLETED'
					? diagnosisCopy.failed.title
					: state.caseId
						? copy.loadErrorTitle
						: copy.uploadErrorTitle}
				description={state.phase === 'COMPLETED'
					? diagnosisCopy.failed.defaultDetail
					: (state.error ?? diagnosisCopy.failed.defaultDetail)}
			/>
			<div class="flex flex-wrap gap-2">
				<Button variant="primary" size="m" onclick={() => onRetry(turn.id)}>
					{copy.retry}
				</Button>
				{#if state.caseId}
					<Button variant="tonal-green" size="m" onclick={() => onOpenCase(state.caseId ?? '')}>
						{copy.openCase}
					</Button>
				{/if}
			</div>
		</article>
	{/if}
{/if}
