<script lang="ts">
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

	function select(next: string) {
		if (disabled || next === value) return;
		value = next;
		onselect?.(next);
	}
</script>

<div
	role="tablist"
	aria-label={ariaLabel}
	class={className}
	style="margin-top: 12px; padding: 4px; border-radius: 999px; background: #FFFFFF; border: 1.5px solid #E1EEE5; display: grid; grid-template-columns: repeat({Math.max(tabs.length, 1)}, 1fr); gap: 4px; box-sizing: border-box; opacity: {disabled ? 0.5 : 1}"
>
	{#each tabs as tab (tab.value)}
		{@const selected = value === tab.value}
		<button
			type="button"
			role="tab"
			aria-selected={selected}
			{disabled}
			onclick={() => select(tab.value)}
			style="height: 40px; padding: 0; border-radius: 999px; border: none; background: {selected
				? '#E4F5E8'
				: 'transparent'}; color: {selected
				? '#1B7A34'
				: '#5F6F66'}; font-size: 15px; font-weight: {selected
				? 600
				: 400}; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: {disabled
				? 'not-allowed'
				: 'pointer'}"
		>
			<span>{tab.label}</span>
			{#if tab.count != null && tab.count > 0}
				<span
					style="min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 999px; background: #E5484D; color: #FFFFFF; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center"
				>
					{tab.count}<span class="sr-only"> {copy.unreadSuffix}</span>
				</span>
			{/if}
		</button>
	{/each}
</div>
