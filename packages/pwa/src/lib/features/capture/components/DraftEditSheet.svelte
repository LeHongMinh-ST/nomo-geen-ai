<script lang="ts">
	import { untrack } from 'svelte';
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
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
		skipLabel?: string;
		submitLabel?: string;
		onchoose?: (value: string) => void;
		onskip?: () => void;
		oncancel?: () => void;
	}

	let {
		open = $bindable(false),
		title = 'Sửa thông tin',
		fieldLabel,
		question,
		options = [],
		value = '',
		allowSkip = true,
		allowText = true,
		skipLabel = 'Để sau',
		submitLabel = 'Xong',
		onchoose,
		onskip,
		oncancel
	}: Props = $props();

	let selected = $state(untrack(() => value));
	let manual = $state('');

	function submit() {
		const next = manual.trim() || selected;
		if (!next) return;
		onchoose?.(next);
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
	description={`Đang sửa: ${fieldLabel}${question ? ` — ${question}` : ''}`}
>
	<div class="mt-2 flex flex-col gap-3">
		{#if options.length}
			<OptionChipGroup options={options} value={selected} onchange={(next) => (selected = String(next))} />
		{/if}
		{#if allowText}
			<TextField
				label="Hoặc nhập khác"
				placeholder="Nhập nội dung cần sửa"
				bind:value={manual}
				hint="Chỉ dùng khi không có lựa chọn phù hợp"
			/>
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
			Hủy
		</Button>
	</div>
</BottomSheet>
