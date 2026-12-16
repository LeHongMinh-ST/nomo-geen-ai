<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils/cn';

	type Tone = 'default' | 'soft' | 'tint' | 'mint' | 'warn' | 'danger' | 'plain';

	interface Props extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
		tone?: Tone;
		children: Snippet;
	}

	let { tone = 'default', class: className = '', children, ...rest }: Props = $props();

	const toneClasses: Record<Tone, string> = {
		default: 'border-[1.5px] border-card-border bg-white',
		soft: 'border-[1.5px] border-card-border-soft bg-white',
		tint: 'border-[1.5px] border-card-border-soft bg-surface-tint',
		mint: 'border border-mint-200 bg-mint-50',
		warn: 'border-[1.5px] border-orange-border bg-orange-50',
		danger: 'border-[1.5px] border-red-border bg-white',
		plain: 'border border-divider bg-white'
	};
</script>

<div class={cn('rounded-card p-4 text-ink', toneClasses[tone], className)} {...rest}>
	{@render children()}
</div>
