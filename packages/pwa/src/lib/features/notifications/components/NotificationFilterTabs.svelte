<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import { notificationComponentsCopy } from '../constants';
	import type { NotificationTabOption } from '../types';

	interface Props {
		tabs: readonly NotificationTabOption[];
		value?: string;
		ariaLabel?: string;
		disabled?: boolean;
		class?: string;
		onselect?: (value: string) => void;
	}

	let {
		tabs,
		value = $bindable(''),
		ariaLabel = notificationComponentsCopy.tabs.defaultLabel,
		disabled = false,
		class: className = '',
		onselect
	}: Props = $props();

	const copy = notificationComponentsCopy.tabs;
	const activeIndex = $derived(Math.max(0, tabs.findIndex((tab) => tab.value === value)));

	function select(next: string) {
		if (disabled || next === value) return;
		value = next;
		onselect?.(next);
	}
</script>

<div class={cn('relative flex w-full items-end border-b border-line-soft', className)}>
	<div role="tablist" aria-label={ariaLabel} class="flex flex-1 items-end">
		{#each tabs as tab (tab.value)}
			<button
				type="button"
				role="tab"
				aria-selected={value === tab.value}
				{disabled}
				class={cn(
					'relative flex min-h-11 flex-1 items-center justify-center gap-1.5 px-1 pb-2.5 text-15 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
					value === tab.value
						? 'font-semibold text-green-700'
						: 'font-normal text-ink-2 active:text-ink'
				)}
				onclick={() => select(tab.value)}
			>
				<span>{tab.label}</span>
				{#if tab.count != null && tab.count > 0}
					<span
						class="inline-flex min-w-[21px] items-center justify-center rounded-pill bg-red-500 px-1.5 text-12 leading-[21px] font-semibold text-white"
					>
						{tab.count}<span class="sr-only"> {copy.unreadSuffix}</span>
					</span>
				{/if}
			</button>
		{/each}
	</div>
	{#if tabs.length > 0}
		<span
			aria-hidden="true"
			class="pointer-events-none absolute bottom-0 left-0 block h-[3px] px-3 transition-transform duration-200 motion-reduce:transition-none"
			style:width={`${100 / tabs.length}%`}
			style:transform={`translate3d(${activeIndex * 100}%, 0, 0)`}
		>
			<span class="block h-[3px] rounded-t-pill bg-green-action"></span>
		</span>
	{/if}
</div>
