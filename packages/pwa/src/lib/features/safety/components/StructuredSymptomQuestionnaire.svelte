<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import NumberUnitInput from '#lib/components/NumberUnitInput.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { cn } from '#lib/utils/cn';
	import { defaultSymptomQuestions, safetyCopy } from '../constants';
	import type { SymptomAnswers, SymptomQuestion } from '../types';

	interface Props {
		questions?: SymptomQuestion[];
		answers?: SymptomAnswers;
		title?: string;
		hint?: string;
		loading?: boolean;
		disabled?: boolean;
		offline?: boolean;
		submitting?: boolean;
		error?: string;
		submitLabel?: string;
		onchange?: (answers: SymptomAnswers) => void;
		onsubmit?: (answers: SymptomAnswers) => void;
		class?: string;
	}

	let {
		questions = defaultSymptomQuestions,
		answers = $bindable<SymptomAnswers>({}),
		title = safetyCopy.symptom.title,
		hint = safetyCopy.symptom.hint,
		loading = false,
		disabled = false,
		offline = false,
		submitting = false,
		error,
		submitLabel = safetyCopy.symptom.submit,
		onchange,
		onsubmit,
		class: className = ''
	}: Props = $props();

	let errors = $state<Record<string, string>>({});

	function numberValue(id: string): number | null {
		const value = answers[id];
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	}

	function setAnswer(id: string, value: string | number | null) {
		if (disabled || submitting) return;
		const next = { ...answers, [id]: value };
		answers = next;
		if (errors[id]) {
			const { [id]: _removed, ...rest } = errors;
			errors = rest;
		}
		onchange?.(next);
	}

	function isAnswered(question: SymptomQuestion): boolean {
		const value = answers[question.id];
		if (question.kind === 'number') {
			return typeof value === 'number' && Number.isFinite(value) && value >= 0;
		}
		return typeof value === 'string' && value.length > 0;
	}

	function submit() {
		if (disabled || offline || submitting || loading) return;
		const nextErrors: Record<string, string> = {};
		for (const question of questions) {
			if (question.required && !isAnswered(question)) {
				nextErrors[question.id] = safetyCopy.symptom.requiredError;
			}
		}
		errors = nextErrors;
		if (Object.keys(nextErrors).length > 0) return;
		onsubmit?.({ ...answers });
	}
</script>

<section
	class={cn(
		'flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
	aria-label={title}
>
	<header class="flex flex-col gap-1">
		<h2 class="type-section m-0 text-ink">{title}</h2>
		{#if hint}
			<p class="m-0 type-caption text-ink-2">{hint}</p>
		{/if}
	</header>

	{#if error}
		<InlineBanner tone="danger" title={safetyCopy.symptom.errorTitle} description={error} />
	{/if}
	{#if offline}
		<InlineBanner tone="warn" description={safetyCopy.symptom.offline} />
	{/if}

	{#if loading}
		<div class="flex flex-col gap-3" role="status">
			<Skeleton class="h-5 w-1/2" />
			<Skeleton class="h-12 w-full rounded-input" />
			<Skeleton class="h-5 w-2/3" />
			<Skeleton class="h-12 w-full rounded-input" />
			<p class="m-0 type-caption text-ink-2">{safetyCopy.symptom.loading}</p>
		</div>
	{:else if questions.length === 0}
		<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
			{safetyCopy.symptom.empty}
		</p>
	{:else}
		<div class="flex flex-col gap-4">
			{#each questions as question (question.id)}
				{#if question.kind === 'number'}
					{@const unitLabel = question.unit ?? 'lần'}
					<div class="flex flex-col gap-1.5">
						<NumberUnitInput
							label={question.label}
							value={numberValue(question.id)}
							unit={unitLabel}
							units={[{ value: unitLabel, label: unitLabel, factorToBase: 1 }]}
							baseUnit={unitLabel}
							placeholder={safetyCopy.symptom.numberPlaceholder}
							min={question.min ?? 0}
							max={question.max}
							step={1}
							showNormalized={false}
							error={errors[question.id]}
							disabled={disabled || submitting || offline}
							onchange={(value) => setAnswer(question.id, value)}
						/>
						{#if errors[question.id]}
							<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
								<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
								{errors[question.id]}
							</p>
						{/if}
					</div>
				{:else}
					<fieldset class="m-0 flex flex-col gap-2 border-0 p-0" aria-label={question.label}>
						<legend class="mb-0.5 p-0 text-15 font-medium text-ink">
							{question.label}
							{#if question.required}<span class="text-red-ink" aria-hidden="true">*</span>{/if}
						</legend>
						{#if question.hint}
							<p class="m-0 type-caption text-ink-2">{question.hint}</p>
						{/if}
						<div class="flex flex-wrap gap-2">
							{#each question.options ?? [] as option (option.value)}
								<Chip
									variant="filter"
									selected={answers[question.id] === option.value}
									disabled={disabled || submitting || offline}
									onclick={() => setAnswer(question.id, option.value)}
								>
									{option.label}
								</Chip>
							{/each}
						</div>
						{#if errors[question.id]}
							<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
								<Icon name="alert-circle" size={16} strokeWidth={2} class="shrink-0" />
								{errors[question.id]}
							</p>
						{/if}
					</fieldset>
				{/if}
			{/each}
		</div>
	{/if}

	{#if onsubmit && !loading}
		<Button
			variant="primary"
			size="l"
			full
			loading={submitting}
			disabled={disabled || offline || submitting}
			onclick={submit}
		>
			{submitting ? safetyCopy.symptom.submitting : submitLabel}
		</Button>
	{/if}
</section>
