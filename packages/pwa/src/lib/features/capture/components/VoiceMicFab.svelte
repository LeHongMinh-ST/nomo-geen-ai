<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';

	interface Props {
		label?: string;
		disabled?: boolean;
		size?: 'md' | 'lg';
		class?: string;
		onclick?: () => void;
	}

	let {
		label = 'Nói để ghi',
		disabled = false,
		size = 'md',
		class: className = '',
		onclick
	}: Props = $props();
</script>

<button
	type="button"
	aria-label={label}
	{disabled}
	class={cn(
		'flex shrink-0 items-center justify-center rounded-pill bg-gradient-avatar text-white shadow-cta-ai transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
		size === 'lg' ? 'size-[84px]' : 'size-[52px]',
		className
	)}
	onclick={onclick}
>
	<Icon name="mic" size={size === 'lg' ? 34 : 24} strokeWidth={1.75} />
</button>
