<script lang="ts">
	import { untrack } from 'svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { captureCopy } from '../constants';
	import type { CaptureChoice } from '../types';
	import OptionChipGroup from './OptionChipGroup.svelte';

	interface Props {
		open?: boolean;
		title?: string;
		fieldLabel: string;
		question?: string;
		options?: CaptureChoice[];
		value?: string;
		allowSkip?: boolean;
		allowText?: boolean;
		hasDependents?: boolean;
		dependentNote?: string;
		skipLabel?: string;
		submitLabel?: string;
		voiceLabel?: string;
		onVoice?: () => void;
		onchoose?: (value: string, source: 'user_chip' | 'user_text') => void;
		onskip?: () => void;
		oncancel?: () => void;
	}

	let {
		open = $bindable(false),
		title = captureCopy.draft.editTitle,
		fieldLabel,
		question,
		options = [],
		value = '',
		allowSkip = true,
		allowText = true,
		hasDependents = false,
		dependentNote,
		skipLabel = captureCopy.question.skipLabel,
		submitLabel = captureCopy.draft.doneLabel,
		voiceLabel = captureCopy.draft.voiceEdit,
		onVoice,
		onchoose,
		onskip,
		oncancel
	}: Props = $props();

	let initialValue = $state(untrack(() => value));
	let selected = $state(untrack(() => value));
	let manual = $state('');
	const changed = $derived(
		selected !== initialValue || (manual.trim().length > 0 && manual.trim() !== initialValue)
	);

	$effect(() => {
		if (open) {
			untrack(() => {
				initialValue = value;
				selected = value;
				manual = '';
			});
		}
	});

	function submit() {
		const typed = manual.trim();
		const next = typed || selected;
		if (!next) return;
		const source: 'user_chip' | 'user_text' =
			!typed && options.length > 0 ? 'user_chip' : 'user_text';
		onchoose?.(next, source);
		open = false;
	}

	function skip() {
		onskip?.();
		open = false;
	}
</script>

<BottomSheet
	bind:open
	{title}
	description={captureCopy.draft.editDescription(fieldLabel, question)}
>
	<div class="mt-2 flex flex-col gap-3">
		{#if hasDependents && changed}
			<InlineBanner
				tone="info"
				description={dependentNote ?? captureCopy.draft.dependentReset}
			/>
		{/if}
		{#if options.length}
			<OptionChipGroup options={options} value={selected} onchange={(next) => (selected = String(next))} />
		{/if}
		{#if allowText}
			<TextField
				label={captureCopy.draft.editOtherLabel}
				placeholder={captureCopy.draft.editOtherPlaceholder}
				bind:value={manual}
				hint={captureCopy.draft.editOtherHint}
			/>
		{/if}
		{#if onVoice}
			<Button variant="tonal-blue" size="m" full onclick={onVoice}>
				<Icon name="giong-noi" size={18} strokeWidth={1.75} />
				{voiceLabel}
			</Button>
		{/if}
		<Button variant="primary" size="l" full disabled={!manual.trim() && !selected} onclick={submit}>
			{submitLabel}
		</Button>
		{#if allowSkip}
			<Button variant="tonal-green" size="m" full onclick={skip}>{skipLabel}</Button>
		{/if}
		<Button
			variant="tonal-green"
			size="dialog"
			full
			onclick={() => {
				open = false;
				oncancel?.();
			}}
		>
			{captureCopy.actions.cancel}
		</Button>
	</div>
</BottomSheet>
