<script lang="ts">
	import { Badge, Button, Icon } from '#lib/components';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { notificationComponentsCopy } from '../constants';
	import type { MorningDigestItem } from '../types';

	interface Props {
		items?: readonly MorningDigestItem[];
		timeLabel?: string;
		title?: string;
		quietHoursRange?: string;
		loading?: boolean;
		disabled?: boolean;
		class?: string;
		onOpen?: (item: MorningDigestItem) => void;
		onReadAloud?: () => void;
		onDismiss?: () => void;
		onViewAll?: () => void;
	}

	let {
		items = [],
		timeLabel = '07:00',
		title = notificationComponentsCopy.digest.defaultTitle,
		quietHoursRange,
		loading = false,
		disabled = false,
		class: className = '',
		onOpen,
		onReadAloud,
		onDismiss,
		onViewAll
	}: Props = $props();

	const copy = notificationComponentsCopy.digest;
	const toneStyles: Record<NonNullable<MorningDigestItem['tone']>, string> = {
		safe: 'border-mint-200 bg-mint-50 text-green-700',
		warn: 'border-orange-border bg-orange-50 text-orange-ink',
		danger: 'border-red-border bg-red-50 text-red-ink',
		info: 'border-blue-200 bg-blue-50 text-blue-600'
	};
</script>

<article class={cn('flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink', className)}>
	<header class="flex items-start gap-3">
		<span class="flex size-11 shrink-0 items-center justify-center rounded-icon-tile border border-mint-200 bg-mint-50 text-green-700">
			<Icon name="thong-bao" size={22} strokeWidth={1.75} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-0.5">
			<h2 class="type-card-title m-0 text-ink">{title}</h2>
			<p class="m-0 type-caption text-ink-2">{copy.subtitle(timeLabel)}</p>
		</div>
		{#if onDismiss}
			<button
				type="button"
				disabled={disabled}
				class="min-h-11 rounded-pill px-2 text-13 font-medium text-ink-2 disabled:opacity-50"
				onclick={() => !disabled && onDismiss?.()}
			>
				{copy.dismiss}
			</button>
		{/if}
	</header>

	{#if loading}
		<p class="m-0 type-caption text-ink-2" role="status">{copy.loading}</p>
	{:else if items.length === 0}
		<p class="m-0 type-caption text-ink-2">{copy.empty}</p>
	{:else}
		<ul class="m-0 flex list-none flex-col gap-2 p-0">
			{#each items as item (item.id)}
				{@const tone = item.tone ?? 'safe'}
				<li>
					<button
						type="button"
						disabled={disabled || !onOpen}
						class="flex min-h-11 w-full items-start gap-2.5 rounded-block border border-card-border-soft bg-surface-tint p-2.5 text-left disabled:cursor-default"
						onclick={() => !disabled && onOpen?.(item)}
					>
						<span
							class={cn(
								'flex size-9 shrink-0 items-center justify-center rounded-icon-tile-sm border',
								toneStyles[tone]
							)}
						>
							<Icon name={(item.icon as IconName | undefined) ?? 'lich'} size={18} strokeWidth={1.75} />
						</span>
						<span class="flex min-w-0 flex-1 flex-col gap-0.5">
							<span class="text-15 font-medium text-ink">{item.title}</span>
							{#if item.detail}
								<span class="type-caption text-ink-2">{item.detail}</span>
							{/if}
							<span class="flex flex-wrap items-center gap-1.5">
								<span class="type-caption text-ink-2">{item.timeLabel}</span>
								{#if tone === 'danger' || tone === 'warn'}
									<Badge tone={tone === 'danger' ? 'danger' : 'warn'} compact>{copy.safetyBadge}</Badge>
								{/if}
							</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if quietHoursRange}
		<p class="m-0 type-caption text-ink-2">{copy.quietNote(quietHoursRange)}</p>
	{/if}

	<div class="flex flex-wrap gap-2">
		{#if onReadAloud}
			<Button variant="tonal-green" size="m" {disabled} onclick={() => !disabled && onReadAloud?.()}>
				<Icon name="giong-noi" size={18} strokeWidth={1.75} />
				{copy.readAloud}
			</Button>
		{/if}
		{#if onViewAll}
			<Button variant="tonal-blue" size="m" {disabled} onclick={() => !disabled && onViewAll?.()}>
				{copy.viewAll}
			</Button>
		{/if}
	</div>
</article>
