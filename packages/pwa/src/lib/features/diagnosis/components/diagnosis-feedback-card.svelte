<script lang="ts">
	import { Button, InlineBanner, TextAreaField, TextField } from '#lib/components';
	import { api, apiErrorMessage, type DiagnosisRating } from '#lib/kernel/api';
	import { cn } from '#lib/utils/cn';
	import { diagnosisCopy } from '../constants';

	interface Props {
		caseId: string;
		onSubmitted?: () => void;
	}

	let { caseId, onSubmitted }: Props = $props();

	let rating = $state<DiagnosisRating | null>(null);
	let actualResult = $state('');
	let note = $state('');
	let submitting = $state(false);
	let sent = $state(false);
	let attempted = $state(false);
	let errorMessage = $state('');

	const copy = diagnosisCopy.feedback;

	async function submitFeedback(): Promise<void> {
		attempted = true;
		if (!rating || submitting) return;
		submitting = true;
		errorMessage = '';
		try {
			await api.submitDiagnosisFeedback(caseId, {
				rating,
				...(actualResult.trim() ? { actualResult: actualResult.trim() } : {}),
				...(note.trim() ? { note: note.trim() } : {}),
			});
			sent = true;
			onSubmitted?.();
		} catch (error) {
			errorMessage = apiErrorMessage(error);
		} finally {
			submitting = false;
		}
	}
</script>

<section
	class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink"
	aria-label={copy.title}
>
	<header class="flex flex-col gap-1">
		<h2 class="type-card-title m-0 text-ink">{copy.title}</h2>
		<p class="m-0 type-caption text-ink-2">{copy.description}</p>
	</header>

	{#if sent}
		<InlineBanner tone="safe" title={copy.successTitle} description={copy.successDetail} />
	{:else}
		<fieldset class="m-0 grid grid-cols-2 gap-2 border-0 p-0">
			<legend class="sr-only">{copy.title}</legend>
			<button
				type="button"
				aria-pressed={rating === 'HELPFUL'}
				class={cn(
					'min-h-12 rounded-pill border-[1.5px] px-3 text-15 font-medium transition-colors active:scale-[0.98]',
					rating === 'HELPFUL'
						? 'border-green-action bg-green-600 text-white'
						: 'border-line bg-white text-ink',
				)}
				onclick={() => (rating = 'HELPFUL')}
			>
				{copy.helpful}
			</button>
			<button
				type="button"
				aria-pressed={rating === 'NOT_HELPFUL'}
				class={cn(
					'min-h-12 rounded-pill border-[1.5px] px-3 text-15 font-medium transition-colors active:scale-[0.98]',
					rating === 'NOT_HELPFUL'
						? 'border-red-500 bg-red-500 text-white'
						: 'border-line bg-white text-ink',
				)}
				onclick={() => (rating = 'NOT_HELPFUL')}
			>
				{copy.notHelpful}
			</button>
		</fieldset>
		{#if attempted && !rating}
			<p role="alert" class="m-0 type-caption text-red-ink">{copy.ratingRequired}</p>
		{/if}

		<TextField
			bind:value={actualResult}
			label={copy.actualResultLabel}
			placeholder={copy.actualResultPlaceholder}
			maxlength={200}
		/>
		<TextAreaField
			bind:value={note}
			label={copy.noteLabel}
			placeholder={copy.notePlaceholder}
			maxlength={1000}
		/>

		{#if errorMessage}
			<InlineBanner tone="danger" title={copy.errorTitle} description={errorMessage} />
		{/if}

		<Button
			variant="primary"
			size="l"
			full
			loading={submitting}
			disabled={submitting}
			onclick={() => void submitFeedback()}
		>
			{submitting ? copy.submitting : copy.submit}
		</Button>
	{/if}
</section>
