<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import NgIcon from '#lib/components/NgIcon.svelte';
	import { advisoryCopy } from '../constants';
	import type {
		AdvisoryAnswerKind,
		AiAction,
		AiAnswerData,
		AiSourceItem,
		SuggestedQuestion,
	} from '../types';
	import AiSources from './AiSources.svelte';
	import SuggestedQuestionChips from './SuggestedQuestionChips.svelte';

	interface Props {
		data?: AiAnswerData;
		error?: string;
		speaking?: boolean;
		fallbackQuestions?: Array<string | SuggestedQuestion>;
		onRetry?: () => void;
		onFallbackSelect?: (question: SuggestedQuestion) => void;
		onReadAloud?: () => void;
		onFeedback?: (value: 'useful' | 'not-useful') => void | Promise<void>;
		actions?: AiAction[];
		class?: string;
		variant?: 'default' | 'voice';
	}

	let {
		data,
		error,
		speaking = false,
		fallbackQuestions = [],
		onRetry,
		onFallbackSelect,
		onReadAloud,
		onFeedback,
		actions = [],
		class: className = '',
		variant = 'default'
	}: Props = $props();

	let feedback = $state<'useful' | 'not-useful' | null>(null);
	let feedbackPending = $state<'useful' | 'not-useful' | null>(null);
	let feedbackError = $state('');

	const details = $derived((data?.details ?? []).slice(0, 3));
	const confidenceLabel = $derived(
		data?.confidence !== undefined ? `Tin cậy ${Math.round(data.confidence * 100)}%` : null
	);
	const answerKindLabel = $derived(
		data?.answerKind ? advisoryCopy.answerKindLabels[data.answerKind] : null
	);
	const answerKindClass: Record<AdvisoryAnswerKind, string> = {
		GROUNDED: 'bg-mint-100 text-green-700',
		FALLBACK: 'bg-yellow-50 text-yellow-ink',
		ESCALATE: 'bg-blue-50 text-blue-600',
		REFUSED: 'bg-red-50 text-red-ink',
	};
	const feedbackStatus = $derived(
		feedback && !feedbackPending && !feedbackError
			? feedback === 'useful'
				? advisoryCopy.feedback.sentUseful
				: advisoryCopy.feedback.sentNotUseful
			: null
	);

	async function chooseFeedback(value: 'useful' | 'not-useful') {
		if (!onFeedback || feedbackPending) return;
		const previous = feedback;
		feedback = value;
		feedbackPending = value;
		feedbackError = '';
		try {
			await onFeedback?.(value);
		} catch {
			feedback = previous;
			feedbackError = advisoryCopy.feedback.error;
		} finally {
			feedbackPending = null;
		}
	}
</script>

{#snippet feedbackRow()}
	<div
		class={variant === 'voice'
			? 'mt-3 flex flex-col gap-1'
			: 'flex flex-col gap-2 border-t border-line-soft pt-3'}
	>
		<div class="flex flex-wrap items-center gap-2">
			{#if onReadAloud && variant !== 'voice'}
				<button
					type="button"
					class="flex size-9 shrink-0 items-center justify-center rounded-pill border border-mint-200 bg-mint-50 text-green-700 active:bg-mint-100"
					aria-label={speaking ? 'Dừng đọc câu trả lời' : 'Nghe lại câu trả lời'}
					aria-pressed={speaking}
					title={speaking ? 'Dừng đọc câu trả lời' : 'Nghe lại câu trả lời'}
					onclick={onReadAloud}
				>
					<Icon name="loa" size={16} strokeWidth={1.85} />
				</button>
			{/if}
			<div class="flex flex-1 items-center justify-end gap-2">
				<button
					type="button"
					aria-pressed={feedback === 'useful'}
					disabled={!onFeedback || feedbackPending !== null}
					class="inline-flex min-h-11 items-center gap-1 rounded-pill px-3 text-13 text-ink-2 aria-pressed:bg-mint-100 aria-pressed:text-green-700 disabled:opacity-60"
					onclick={() => void chooseFeedback('useful')}
				>
					<Icon name="check" size={15} strokeWidth={2.25} />
					Hữu ích
				</button>
				<button
					type="button"
					aria-pressed={feedback === 'not-useful'}
					disabled={!onFeedback || feedbackPending !== null}
					class="inline-flex min-h-11 items-center gap-1 rounded-pill px-3 text-13 text-ink-2 aria-pressed:bg-red-50 aria-pressed:text-red-ink disabled:opacity-60"
					onclick={() => void chooseFeedback('not-useful')}
				>
					<Icon name="x" size={15} strokeWidth={2.25} />
					Không đúng
				</button>
			</div>
		</div>
		{#if feedbackError}
			<p role="alert" class="m-0 text-13 text-red-ink">{feedbackError}</p>
		{:else if feedbackStatus}
			<p role="status" class="m-0 text-13 text-ink-2">{feedbackStatus}</p>
		{/if}
	</div>
{/snippet}

{#snippet sourcePill(source: AiSourceItem)}
	<span
		style="display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;padding:5px 10px;border-radius:999px;background:#EAF4FB;color:#0A5A9C;font-size:13px;line-height:18px;max-width:100%;"
	>
		<NgIcon name="folder" size={14} stroke="#0A5A9C" strokeWidth={1.8} />
		<span>Dựa trên: {source.title}</span>
		{#if source.subtitle}<span>· {source.subtitle}</span>{/if}
		{#if source.chunkId}<span>Mã đoạn: {source.chunkId}</span>{/if}
	</span>
{/snippet}

<article
	data-answer-kind={data?.answerKind}
	class={variant === 'voice'
		? `flex flex-col rounded-[22px] bg-white p-4 text-ink ${className}`
		: `flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink ${className}`}
	style={variant === 'voice'
		? 'padding:16px;background:#FFFFFF;border-radius:22px;box-shadow:0 1px 2px rgba(16,38,26,0.05),0 6px 18px rgba(16,38,26,0.07);color:#10261A;'
		: undefined}
>
	{#if error}
		<InlineBanner tone="danger" title="Em chưa trả lời được câu này" description={error} />
		{#if onRetry}
			<Button variant="primary" size="m" full onclick={onRetry}>Thử lại</Button>
		{/if}
		{#if fallbackQuestions.length}
			<SuggestedQuestionChips
				questions={fallbackQuestions}
				title="Bạn thử hỏi một trong các câu sau:"
				onselect={onFallbackSelect}
			/>
		{/if}
	{:else if data && variant === 'voice'}
		<span
			style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:#1B7A34;"
		>
			<span
				style="width:32px;height:32px;border-radius:10px;background:#FFFFFF;box-shadow:inset 0 0 0 1.5px #D6EEDC;display:flex;align-items:center;justify-content:center;flex-shrink:0;color:#1B7A34;"
			>
				<Icon name="sparkle" size={17} strokeWidth={1.8} />
			</span>
			NomoGreen AI
		</span>
		{#if answerKindLabel || confidenceLabel}
			<div class="mt-2 flex flex-wrap items-center gap-1.5">
				{#if data.answerKind && answerKindLabel}
					<span
						data-answer-kind-label={data.answerKind}
						class={`inline-flex w-fit items-center rounded-pill px-2 py-0.5 text-12 font-medium ${answerKindClass[data.answerKind]}`}
					>
						{answerKindLabel}
					</span>
				{/if}
				{#if confidenceLabel}
					<span class="rounded-md bg-blue-50 px-2 py-0.5 text-12 font-medium text-blue-600">
						{confidenceLabel}
					</span>
				{/if}
			</div>
		{/if}
		<h2 style="margin:12px 0 0;font-size:20px;line-height:27px;font-weight:600;color:#10261A;">
			{data.conclusion}
		</h2>
		{#if data.imageUrl}
			<img
				src={data.imageUrl}
				alt={data.imageAlt ?? 'Ảnh kèm câu trả lời'}
				style="margin-top:10px;max-height:192px;width:100%;border-radius:16px;object-fit:cover;"
				loading="lazy"
			/>
		{/if}
		{#if details.length}
			<ul style="margin:10px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px;">
				{#each details as detail (detail)}
					<li style="display:flex;gap:10px;font-size:16px;line-height:23px;color:#10261A;">
						<span
							style="width:7px;height:7px;margin-top:8px;border-radius:999px;background:#2E9E47;flex-shrink:0;"
							aria-hidden="true"
						></span>
						<span>{detail}</span>
					</li>
				{/each}
			</ul>
		{/if}
		{#if data.sources?.length}
			<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:6px;">
				{#each data.sources as source (`${source.title}-${source.chunkId ?? source.url ?? ''}-${source.version ?? ''}`)}
					{#if source.url}
						<a
							href={source.url}
							target="_blank"
							rel="noreferrer"
							style="text-decoration:none;"
						>
							{@render sourcePill(source)}
						</a>
					{:else}
						{@render sourcePill(source)}
					{/if}
				{/each}
			</div>
		{/if}
		{#if data.disclaimer}
			<p style="margin:10px 0 0;font-size:12px;line-height:17px;color:#5F6F66;">
				{data.disclaimer}
			</p>
		{/if}
		{#if actions.length}
			<div class="mt-3 flex flex-col gap-2">
				{#each actions as action (action.label)}
					<Button
						variant={action.variant ?? 'tonal-green'}
						size="m"
						full
						onclick={action.onclick}
					>
						{#if action.icon}<Icon name={action.icon} size={18} strokeWidth={1.75} />{/if}
						{action.label}
					</Button>
				{/each}
			</div>
		{/if}
		{@render feedbackRow()}
	{:else if data}
		<div class="flex items-start gap-2.5">
			<span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring">
				<Icon name="leaf" size={18} strokeWidth={1.75} />
			</span>
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				{#if data.answerKind && answerKindLabel}
					<span
						data-answer-kind-label={data.answerKind}
						class={`inline-flex w-fit items-center rounded-pill px-2 py-0.5 text-12 font-medium ${answerKindClass[data.answerKind]}`}
					>
						{answerKindLabel}
					</span>
				{/if}
				<p class="m-0 text-17 leading-6 font-semibold text-ink">{data.conclusion}</p>
			</div>
			{#if confidenceLabel}
				<span class="shrink-0 rounded-md bg-blue-50 px-2 py-0.5 text-12 font-medium text-blue-600">
					{confidenceLabel}
				</span>
			{/if}
		</div>

		{#if data.imageUrl}
			<img
				src={data.imageUrl}
				alt={data.imageAlt ?? 'Ảnh kèm câu trả lời'}
				class="max-h-48 w-full rounded-thumb object-cover"
				loading="lazy"
			/>
		{/if}

		{#if details.length}
			<ul class="m-0 flex list-none flex-col gap-1.5 p-0">
				{#each details as detail (detail)}
					<li class="flex items-start gap-2 type-body text-ink">
						<span class="mt-2 size-1.5 shrink-0 rounded-pill bg-green-action" aria-hidden="true"></span>
						<span>{detail}</span>
					</li>
				{/each}
			</ul>
		{/if}

		{#if data.sources?.length}
			<div class="rounded-block border border-line-soft bg-surface-tint p-3">
				<AiSources sources={data.sources} />
			</div>
		{/if}

		{#if data.disclaimer}
			<p class="m-0 rounded-block bg-surface-fill px-3 py-2 type-caption text-ink-2">{data.disclaimer}</p>
		{/if}

		{#if actions.length}
			<div class="flex flex-col gap-2">
				{#each actions as action (action.label)}
					<Button
						variant={action.variant ?? 'tonal-green'}
						size="m"
						full
						onclick={action.onclick}
					>
						{#if action.icon}<Icon name={action.icon} size={18} strokeWidth={1.75} />{/if}
						{action.label}
					</Button>
				{/each}
			</div>
		{/if}

		{@render feedbackRow()}
	{/if}
</article>
