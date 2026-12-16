<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import BottomSheet from './BottomSheet.svelte';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import type { ActionSheetItem } from './types';

	interface Props {
		open?: boolean;
		title: string;
		description?: string;
		items: ActionSheetItem[];
		cancelLabel?: string;
		onselect: (item: ActionSheetItem) => void;
		oncancel?: () => void;
	}

	let {
		open = $bindable(false),
		title,
		description,
		items,
		cancelLabel = 'Hủy',
		onselect,
		oncancel
	}: Props = $props();

	const toneClasses: Record<NonNullable<ActionSheetItem['tone']>, string> = {
		default: 'border-mint-200 bg-mint-50 text-green-700',
		safe: 'border-mint-200 bg-mint-50 text-green-700',
		warn: 'border-orange-border bg-yellow-50 text-orange-ink',
		danger: 'border-red-border bg-red-50 text-red-ink',
		info: 'border-blue-200 bg-blue-50 text-blue-600'
	};

	function choose(item: ActionSheetItem) {
		if (item.disabled) return;
		onselect(item);
		open = false;
	}

	function cancel() {
		open = false;
		oncancel?.();
	}
</script>

<BottomSheet bind:open {title} {description}>
	<div class="mt-1 flex flex-col">
		{#each items as item (item.value)}
			<button
				type="button"
				disabled={item.disabled}
				class="flex min-h-[60px] items-center gap-3.5 border-b border-line-soft bg-transparent text-left text-ink disabled:cursor-not-allowed disabled:opacity-50"
				onclick={() => choose(item)}
			>
				<span
					class={cn(
						'flex size-11 shrink-0 items-center justify-center rounded-block-sm border',
						toneClasses[item.tone ?? 'default']
					)}
				>
					<Icon name={item.icon ?? 'nhan-dien'} size={22} strokeWidth={1.75} />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-16">{item.label}</span>
					{#if item.description}
						<span class="type-caption text-ink-2">{item.description}</span>
					{/if}
				</span>
				<Icon name="chevron-right" size={18} strokeWidth={1.75} class="shrink-0 text-ink-2" />
			</button>
		{/each}
		<Button variant="tonal-green" size="dialog" full class="mt-3" onclick={cancel}>{cancelLabel}</Button>
	</div>
</BottomSheet>
