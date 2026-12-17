<script lang="ts">
	import { Badge, Icon } from '#lib/components';
	import { cn } from '#lib/utils/cn';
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
	const categoryLabel = $derived(copy.categories[item.category] ?? '');
	const tone = $derived(
		item.category === 'weather' ? 'info' : item.category === 'reminder' ? 'safe' : 'neutral'
	);
	const interactive = $derived(Boolean(onopen) && !disabled && !marking);
</script>

<article
	class={cn(
		'relative flex w-full items-start gap-3 rounded-[20px] border-[1.5px] p-3.5 text-left',
		item.unread ? 'border-mint-200 bg-mint-50' : 'border-card-border-soft bg-white',
		className
	)}
	aria-label={item.title}
>
	<span
		class="flex size-[52px] shrink-0 items-center justify-center rounded-icon-tile border border-mint-200 bg-white text-green-700 shadow-lift-sm"
		aria-hidden="true"
	>
		<Icon name={item.icon} size={24} strokeWidth={1.8} />
	</span>
	<div class="flex min-w-0 flex-1 flex-col gap-1">
		<div class="flex items-start gap-2">
			<button
				type="button"
				disabled={!interactive}
				class="min-h-11 min-w-0 flex-1 bg-transparent text-left disabled:cursor-default"
				aria-label={onopen ? `${copy.item.openDefault}: ${item.title}` : item.title}
				onclick={() => interactive && onopen?.(item)}
			>
				<span class="block pr-4 text-17 leading-[24px] font-semibold text-ink">{item.title}</span>
				<span class="mt-1 block text-15 leading-[22px] text-ink-2">{item.body}</span>
			</button>
			{#if item.unread}
				<span class="mt-2 size-2.5 shrink-0 rounded-pill bg-green-leaf">
					<span class="sr-only">{copy.item.unreadLabel}</span>
				</span>
			{/if}
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if categoryLabel}
				<Badge tone={tone} compact showIcon={false}>{categoryLabel}</Badge>
			{/if}
			<span class="type-caption text-ink-2">{item.timeLabel}</span>
			{#if item.unread && onmarkRead}
				<button
					type="button"
					disabled={disabled || marking}
					class="min-h-11 rounded-pill px-2 text-13 font-medium text-green-700 disabled:opacity-50"
					onclick={() => onmarkRead?.(item)}
				>
					{marking ? copy.item.marking : copy.item.markRead}
				</button>
			{/if}
		</div>
	</div>
</article>
