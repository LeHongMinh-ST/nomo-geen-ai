<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths';

	interface Props {
		icon: IconName;
		title: string;
		note?: string;
		danger?: boolean;
		/** Line above, between this row and the one before it. */
		divider?: boolean;
		onclick: () => void;
	}

	let { icon, title, note, danger = false, divider = true, onclick }: Props = $props();
</script>

<button
	type="button"
	class="ng-btn"
	{onclick}
	style="width: 100%; min-height: 58px; display: flex; align-items: center; gap: 14px; text-align: left; {divider
		? 'border-top: 1px solid #EEF3EF'
		: ''}"
>
	<span style="color: {danger ? '#B42318' : '#1B7A34'}; display: flex"><Icon name={icon} size={22} /></span>
	<span style="flex: 1; min-width: 0; display: flex; flex-direction: column">
		<span style="font-size: 16px; line-height: 21px; color: {danger ? '#B42318' : '#10261A'}">{title}</span>
		{#if note}
			<span
				style="font-size: 13px; line-height: 18px; color: #5F6F66; overflow: hidden; text-overflow: ellipsis; white-space: nowrap"
			>
				{note}
			</span>
		{/if}
	</span>
	{#if !danger}
		<span style="color: #8A988F; display: flex"><Icon name="chevron-right" size={18} /></span>
	{/if}
</button>
