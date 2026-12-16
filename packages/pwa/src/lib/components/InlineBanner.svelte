<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';
	import type { BannerTone } from './types';

	interface Props {
		tone?: BannerTone;
		title?: string;
		description?: string;
		icon?: IconName;
		actionLabel?: string;
		onAction?: () => void;
		dismissible?: boolean;
		onDismiss?: () => void;
		class?: string;
		children?: Snippet;
	}

	let {
		tone = 'info',
		title,
		description,
		icon,
		actionLabel,
		onAction,
		dismissible = false,
		onDismiss,
		class: className = '',
		children
	}: Props = $props();

	const styles: Record<BannerTone, { wrap: string; icon: string; ink: string; defaultIcon: IconName }> = {
		info: {
			wrap: 'border-blue-200 bg-blue-50',
			icon: 'bg-white text-blue-600',
			ink: 'text-ink-blue',
			defaultIcon: 'info'
		},
		safe: {
			wrap: 'border-mint-200 bg-verdict-safe-tint',
			icon: 'bg-white text-green-700',
			ink: 'text-green-700',
			defaultIcon: 'check'
		},
		warn: {
			wrap: 'border-orange-border bg-orange-50',
			icon: 'bg-weather-icon-bg text-orange-ink',
			ink: 'text-orange-ink-2',
			defaultIcon: 'alert-dot'
		},
		danger: {
			wrap: 'border-red-border bg-red-wash',
			icon: 'bg-white text-red-ink',
			ink: 'text-red-ink',
			defaultIcon: 'x'
		}
	};

	const config = $derived(styles[tone]);
</script>

<div
	role={tone === 'danger' ? 'alert' : 'status'}
	class={cn(
		'flex items-start gap-3 rounded-card border-[1.5px] p-3.5 text-ink',
		config.wrap,
		className
	)}
>
	<span
		class={cn(
			'flex size-10 shrink-0 items-center justify-center rounded-pill border border-white/70',
			config.icon
		)}
	>
		<Icon name={icon ?? config.defaultIcon} size={20} strokeWidth={2} />
	</span>
	<div class="flex min-w-0 flex-1 flex-col gap-1">
		{#if title}
			<p class={cn('m-0 text-15 font-semibold', config.ink)}>{title}</p>
		{/if}
		{#if description}
			<p class={cn('m-0 type-body text-ink-2', tone === 'warn' && 'text-ink-warm')}>{description}</p>
		{/if}
		{#if children}
			<div class="text-15 text-ink-2">{@render children()}</div>
		{/if}
		{#if actionLabel}
			<button
				type="button"
				class="mt-1 min-h-11 self-start text-15 font-medium text-blue-600 underline-offset-2 hover:underline"
				onclick={onAction}
			>
				{actionLabel}
			</button>
		{/if}
	</div>
	{#if dismissible}
		<button
			type="button"
			aria-label="Đóng thông báo"
			class="flex size-11 shrink-0 items-center justify-center rounded-pill text-ink-2 active:bg-black/5"
			onclick={onDismiss}
		>
			<Icon name="x" size={18} strokeWidth={2} />
		</button>
	{/if}
</div>
