<script lang="ts">
	import { Icon } from '#lib/components';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';

	interface Props {
		icon: IconName;
		label: string;
		href?: string;
		onclick?: () => void;
		tone?: 'default' | 'danger';
	}

	let { icon, label, href, onclick, tone = 'default' }: Props = $props();

	const rowClass =
		'flex min-h-[52px] w-full items-center gap-3 rounded-block-sm bg-transparent px-2 text-left transition-colors active:bg-surface-tint';
	const iconClass = $derived(tone === 'danger' ? 'text-red-ink' : 'text-green-700');
	const labelClass = $derived(tone === 'danger' ? 'text-red-ink' : 'text-ink');
</script>

{#if href}
	<a href={href} class={rowClass}>
		<Icon name={icon} size={22} strokeWidth={1.8} class={cn('shrink-0', iconClass)} />
		<span class={cn('min-w-0 flex-1 text-16 leading-6', labelClass)}>{label}</span>
		{#if tone !== 'danger'}
			<Icon name="chevron-right" size={19} strokeWidth={1.75} class="shrink-0 text-ink-2" />
		{/if}
	</a>
{:else}
	<button type="button" class={rowClass} {onclick}>
		<Icon name={icon} size={22} strokeWidth={1.8} class={cn('shrink-0', iconClass)} />
		<span class={cn('min-w-0 flex-1 text-16 leading-6', labelClass)}>{label}</span>
		{#if tone !== 'danger'}
			<Icon name="chevron-right" size={19} strokeWidth={1.75} class="shrink-0 text-ink-2" />
		{/if}
	</button>
{/if}
