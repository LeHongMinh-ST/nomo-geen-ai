<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { cameraCopy } from '../constants';

	type Tone = 'default' | 'safe' | 'warn' | 'danger';

	interface Props {
		label: string;
		value?: string | null;
		hint?: string;
		missingText?: string;
		tone?: Tone;
		icon?: IconName;
		class?: string;
	}

	let {
		label,
		value,
		hint,
		missingText = cameraCopy.label.missingValue,
		tone = 'default',
		icon,
		class: className = ''
	}: Props = $props();

	const text = $derived(typeof value === 'string' ? value.trim() : '');
	const missing = $derived(text.length === 0);

	const toneClasses: Record<Tone, string> = {
		default: 'border-line-soft bg-white',
		safe: 'border-mint-200 bg-verdict-safe-tint',
		warn: 'border-orange-border bg-orange-50',
		danger: 'border-red-border bg-red-wash'
	};
	const valueTone: Record<Tone, string> = {
		default: 'text-ink',
		safe: 'text-green-700',
		warn: 'text-orange-ink-2',
		danger: 'text-red-ink'
	};
</script>

<div
	class={cn(
		'flex items-start gap-2.5 rounded-block border p-3',
		missing ? 'border-orange-border bg-yellow-50' : toneClasses[tone],
		className
	)}
>
	{#if icon}
		<span
			class={cn(
				'flex size-8 shrink-0 items-center justify-center rounded-pill',
				missing ? 'bg-white text-orange-ink' : 'bg-white text-green-700 shadow-inset-ring'
			)}
		>
			<Icon name={icon} size={16} strokeWidth={1.75} />
		</span>
	{/if}
	<div class="flex min-w-0 flex-1 flex-col gap-0.5">
		<span class="type-caption text-ink-2">{label}</span>
		{#if missing}
			<span class="flex items-center gap-1.5 text-15 font-medium text-yellow-ink">
				<Icon name="alert-dot" size={15} strokeWidth={2.25} class="shrink-0" />
				<span>{missingText}</span>
			</span>
		{:else}
			<span class={cn('text-15 leading-[22px] font-semibold', valueTone[tone])}>{text}</span>
		{/if}
		{#if hint}
			<span class="type-caption text-ink-2">{hint}</span>
		{/if}
	</div>
</div>
