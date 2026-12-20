<script lang="ts">
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	type ToastTone = 'success' | 'warn' | 'danger';

	interface Props {
		open?: boolean;
		message: string;
		tone?: ToastTone;
		actionLabel?: string;
		onAction?: () => void;
		duration?: number;
		icon?: IconName;
		class?: string;
	}

	let {
		open = $bindable(true),
		message,
		tone = 'success',
		actionLabel,
		onAction,
		duration = 4000,
		icon,
		class: className = ''
	}: Props = $props();

	const toneConfig: Record<ToastTone, { icon: IconName; iconBg: string; wrap: string; role: string }> = {
		success: { icon: 'check', iconBg: 'bg-green-leaf', wrap: 'bg-ink', role: 'status' },
		warn: { icon: 'alert-dot', iconBg: 'bg-yellow-500', wrap: 'bg-ink', role: 'alert' },
		danger: { icon: 'alert-circle', iconBg: 'bg-red-500', wrap: 'bg-red-ink', role: 'alert' }
	};
	const config = $derived(toneConfig[tone]);

	$effect(() => {
		if (!open || duration <= 0) return;
		const timer = setTimeout(() => {
			open = false;
		}, duration);
		return () => clearTimeout(timer);
	});
</script>

{#if open}
	<div
		role={config.role}
		aria-live={config.role === 'alert' ? 'assertive' : 'polite'}
		class={cn(
			'safe-bottom-toast fixed left-1/2 z-[60] flex w-[calc(100%-40px)] max-w-[390px] -translate-x-1/2 items-center gap-2.5 rounded-pill py-2.5 pr-2.5 pl-3.5 text-15 text-white animate-fade-in',
			config.wrap,
			className
		)}
	>
		<span
			class={cn(
				'flex size-[26px] shrink-0 items-center justify-center rounded-pill text-white',
				config.iconBg
			)}
		>
			<Icon name={icon ?? config.icon} size={14} strokeWidth={3} class="text-white" />
		</span>
		<span class="min-w-0 flex-1">{message}</span>
		{#if actionLabel}
			<button
				type="button"
				class="shrink-0 bg-transparent px-2 py-1 text-15 font-medium text-toast-link"
				onclick={() => {
					onAction?.();
					open = false;
				}}
			>
				{actionLabel}
			</button>
		{/if}
	</div>
{/if}
