<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { captureCopy } from '../constants';
	import type { CaptureChoice, CaptureFallbackAction } from '../types';
	import OptionChipGroup from './OptionChipGroup.svelte';

	interface Props {
		question: string;
		chips?: CaptureChoice[];
		value?: string | string[];
		multiple?: boolean;
		maxWords?: number;
		maxCandidates?: number;
		allowSkip?: boolean;
		skipLabel?: string;
		fallbackActions?: CaptureFallbackAction[];
		heard?: boolean;
		speaking?: boolean;
		onChoose?: (value: string | string[]) => void;
		onFallback?: (action: CaptureFallbackAction) => void;
		onSkip?: () => void;
		onReadAloud?: () => void;
		children?: Snippet;
		class?: string;
	}

	let {
		question,
		chips = [],
		value = '',
		multiple = false,
		maxWords = 15,
		maxCandidates,
		allowSkip = true,
		skipLabel = captureCopy.question.skipLabel,
		fallbackActions = ['other', 'unknown'],
		heard = false,
		speaking = false,
		onChoose,
		onFallback,
		onSkip,
		onReadAloud,
		children,
		class: className = ''
	}: Props = $props();

	const words = $derived(question.trim().split(/\s+/).filter(Boolean));
	const truncated = $derived(words.length > maxWords);
	const displayQuestion = $derived(
		truncated ? `${words.slice(0, maxWords).join(' ')}…` : question
	);

	function handleFallback(action: CaptureFallbackAction) {
		if (action === 'later') {
			onSkip?.();
			return;
		}
		if (onFallback) onFallback(action);
		else onChoose?.(action);
	}
</script>

<div class={`flex items-start gap-2.5 ${className}`}>
	<span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring">
		<Icon name="leaf" size={18} strokeWidth={1.75} />
	</span>
	<div class="flex min-w-0 max-w-[320px] flex-1 flex-col gap-2.5 rounded-[6px_20px_20px_20px] border border-divider bg-mint-50 px-3.5 py-3 text-15 leading-[22px] text-ink">
		<p class="m-0 font-medium" title={truncated ? question : undefined}>{displayQuestion}</p>
		{#if chips.length}
			<OptionChipGroup
				options={chips}
				{value}
				{multiple}
				{maxCandidates}
				{fallbackActions}
				onchange={onChoose}
				onfallback={handleFallback}
			/>
		{/if}
		{#if children}{@render children()}{/if}
		<div class="flex flex-wrap items-center gap-2">
			{#if onReadAloud}
				<button
					type="button"
					class="inline-flex min-h-11 items-center gap-1 rounded-pill border border-mint-200 bg-white px-3 text-13 font-medium text-green-700 active:bg-mint-100"
					aria-pressed={speaking}
					onclick={onReadAloud}
				>
					<Icon name="giong-noi" size={16} strokeWidth={1.75} />
					{speaking ? captureCopy.question.reading : captureCopy.question.readAloud}
				</button>
			{/if}
			{#if heard}
				<span class="type-caption text-ink-2">{captureCopy.question.heard}</span>
			{/if}
			{#if allowSkip}
				<button
					type="button"
					class="inline-flex min-h-11 items-center rounded-pill px-3 text-14 text-ink-2 underline-offset-2 hover:underline"
					onclick={onSkip}
				>
					{skipLabel}
				</button>
			{/if}
		</div>
	</div>
</div>
