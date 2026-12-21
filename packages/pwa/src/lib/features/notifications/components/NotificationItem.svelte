<script lang="ts">
	import { Icon } from '#lib/components';
	import { notificationComponentsCopy } from '../constants';
	import type { NotificationEntry } from '../model';

	interface Props {
		item: NotificationEntry;
		disabled?: boolean;
		marking?: boolean;
		class?: string;
		onopen?: (item: NotificationEntry) => void;
		onmarkRead?: (item: NotificationEntry) => void;
	}

	let {
		item,
		disabled = false,
		marking = false,
		class: className = '',
		onopen,
		onmarkRead
	}: Props = $props();

	const copy = notificationComponentsCopy;
	const interactive = $derived(Boolean(onopen) && !disabled && !marking);
</script>

<article
	class={className}
	aria-label={item.title}
	style="padding: 14px; border-radius: 20px; background: {item.unread
		? '#F3FAF4'
		: '#FFFFFF'}; border: 1.5px solid {item.unread
		? '#BFE3C8'
		: '#E1EEE5'}; box-shadow: 0 1px 2px rgba(16,38,26,0.04); color: #10261A; text-align: left"
>
	<button
		type="button"
		disabled={!interactive}
		aria-label={onopen ? `${copy.item.openDefault}: ${item.title}` : item.title}
		onclick={() => interactive && onopen?.(item)}
		style="display: flex; gap: 12px; width: 100%; padding: 0; border: none; background: transparent; text-align: left; color: #10261A; cursor: {interactive
			? 'pointer'
			: 'default'}"
	>
		<span
			aria-hidden="true"
			style="width: 44px; height: 44px; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #D6EEDC; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: #1B7A34"
		>
			<Icon name={item.icon} size={22} strokeWidth={1.8} />
		</span>
		<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px">
			<span style="display: flex; align-items: flex-start; gap: 8px">
				<b style="flex: 1; font-size: 16px; line-height: 22px; font-weight: {item.unread ? 600 : 500}">
					{item.title}
				</b>
				{#if item.unread}
					<span
						style="margin-top: 7px; width: 9px; height: 9px; border-radius: 999px; background: #2E9E47; flex-shrink: 0"
					>
						<span class="sr-only">{copy.item.unreadLabel}</span>
					</span>
				{/if}
			</span>
			<span style="font-size: 15px; line-height: 22px; color: #5F6F66">{item.body}</span>
			<span style="font-size: 13px; color: #8A988F">{item.timeLabel}</span>
		</span>
	</button>
	{#if item.unread && onmarkRead}
		<div style="margin: 10px 0 0 56px">
			<button
				type="button"
				disabled={disabled || marking}
				onclick={() => onmarkRead?.(item)}
				style="height: 40px; padding: 0 16px; border-radius: 999px; border: none; background: #1E8B3C; color: #FFFFFF; font-size: 15px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; opacity: {disabled || marking
					? 0.5
					: 1}"
			>
				{marking ? copy.item.marking : copy.item.markRead}
			</button>
		</div>
	{/if}
</article>
