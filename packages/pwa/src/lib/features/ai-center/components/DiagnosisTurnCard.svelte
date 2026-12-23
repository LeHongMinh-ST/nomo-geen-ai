<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { Badge, Button, Icon, InlineBanner } from '#lib/components';
	import { authState } from '#lib/features/auth';
	import {
		candidateSourceLabel,
		confidencePercent,
		DiagnosisObservation,
		diagnosisCopy,
		diagnosisMediaSignedUrlQueryOptions,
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
	const mediaId = $derived(state?.case?.mediaIds[0] ?? '');
	const mediaQuery = createQuery(() =>
		diagnosisMediaSignedUrlQueryOptions(
			authState.session?.household.householdId ?? null,
			mediaId,
		),
	);
	const mediaUrl = $derived(mediaQuery.data?.url ?? '');
</script>

{#snippet uploadedPhoto()}
	{#if mediaUrl}
		<img
			src={mediaUrl}
			alt={copy.uploadedPhotoAlt}
			class="h-40 w-full rounded-block object-cover"
		/>
	{:else if mediaId}
		<div
			role="img"
			aria-label={mediaQuery.isError ? copy.mediaLoadError : copy.mediaLoading}
			class="h-40 w-full rounded-block bg-surface-tint"
		></div>
	{/if}
{/snippet}

{#if state}
	{#if state.phase === 'UPLOADING' || state.phase === 'ANALYZING'}
		<article
			class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
			role="status"
			aria-live="polite"
		>
			{@render uploadedPhoto()}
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
		{@const retake = view.retake}
		<article
			class="flex flex-col gap-3 rounded-card border-[1.5px] border-orange-border bg-orange-50 p-4 text-ink"
		>
			{@render uploadedPhoto()}
			<header class="flex items-start gap-3">
				<span
					class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-orange-ink shadow-lift-sm"
					aria-hidden="true"
				>
					<Icon name="alert-dot" size={22} strokeWidth={2} />
				</span>
				<div class="flex min-w-0 flex-1 flex-col items-start gap-1">
					<h3 class="type-card-title m-0 text-ink">{retake.title}</h3>
					<Badge tone="warn" compact>{retake.label}</Badge>
				</div>
			</header>
			<InlineBanner tone="warn" description={retake.guidance} />
			{#if retake.observation}
				<DiagnosisObservation observation={retake.observation} />
			{/if}
			{#if view.retakeFlags.length > 0}
				<ul class="m-0 flex list-none flex-wrap gap-2 p-0">
					{#each view.retakeFlags as flag (flag)}
						<li
							class="inline-flex items-center gap-1.5 rounded-pill bg-yellow-50 px-3 py-1.5 text-13 font-medium text-yellow-ink"
						>
							<Icon name="alert-dot" size={15} strokeWidth={2.25} class="shrink-0" />
							{flag}
						</li>
					{/each}
				</ul>
			{/if}
			<div class="flex flex-wrap gap-2">
				<Button variant="primary" size="m" onclick={onRetake}>
					{retake.button}
				</Button>
				<Button variant="tonal-green" size="m" onclick={() => onOpenCase(state.caseId ?? '')}>
					{copy.openCase}
				</Button>
			</div>
		</article>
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
				{#if state.retryable}
					<Button variant="primary" size="m" onclick={() => onRetry(turn.id)}>
						{copy.retry}
					</Button>
				{:else}
					<Button variant="primary" size="m" onclick={onRetake}>
						{diagnosisCopy.retake.retakeButton}
					</Button>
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
			{@render uploadedPhoto()}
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
					<div class="flex flex-wrap items-center gap-2">
						<Badge tone="info" compact>{view.topConfidenceLabel}</Badge>
						<span class="type-caption text-ink-2">{view.topSource}</span>
					</div>
				</div>
			</header>

			{#if view.top.observedSymptoms.length > 0}
				<p class="m-0 type-caption text-ink-2">
					<span class="font-semibold text-ink">{copy.observedSymptomsLabel}</span>
					{view.top.observedSymptoms.join(' · ')}
				</p>
			{/if}

			{#if view.others.length > 0}
				<div class="flex flex-col gap-2 rounded-block bg-surface-tint p-3">
					<span class="type-caption font-semibold text-ink-2">
						{diagnosisCopy.result.sourceTitle}
					</span>
					<ul class="m-0 flex list-none flex-col gap-2 p-0">
						{#each view.others as candidate (candidate.candidateId)}
							<li class="flex flex-col gap-0.5">
								<div class="flex items-center justify-between gap-2">
									<span class="text-14 font-medium text-ink">
										#{candidate.rank} {candidate.label || copy.unknownLabel}
									</span>
									<Badge tone="info" compact>
										{copy.confidence(confidencePercent(candidate.confidence))}
									</Badge>
								</div>
								<span class="type-caption text-ink-2">{candidateSourceLabel(candidate)}</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			<div class="flex flex-col gap-1 rounded-block bg-surface-tint p-3">
				<span class="type-caption font-semibold text-ink-2">
					{diagnosisCopy.result.disclaimerTitle}
				</span>
				<p class="m-0 type-body text-ink">{view.disclaimer}</p>
			</div>

			<div class="flex flex-wrap gap-2">
				<Button variant="tonal-green" size="m" onclick={() => onOpenCase(state.caseId ?? '')}>
					{copy.openCase}
				</Button>
			</div>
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
