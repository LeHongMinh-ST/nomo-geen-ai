<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		direction: 'up' | 'down';
		value: string;
		class?: string;
	}

	let { direction, value, class: className = '' }: Props = $props();
</script>

<span
	class={cn(
		'inline-flex items-center gap-[3px] rounded-lg px-2 py-[3px] text-15 font-medium',
		direction === 'up' ? 'bg-mint-100 text-green-700' : 'bg-red-50 text-red-ink',
		className
	)}
>
	<Icon name={direction === 'up' ? 'trend-up' : 'trend-down'} size={15} strokeWidth={2.25} />
	{value}
</span>
