<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		name: string;
		src?: string;
		size?: 'sm' | 'md' | 'lg';
		online?: boolean;
		class?: string;
	}

	let { name, src, size = 'md', online = false, class: className = '' }: Props = $props();

	const sizes = {
		sm: 'size-8 text-12',
		md: 'size-10 text-14',
		lg: 'size-16 text-18'
	};

	const initials = $derived(
		name
			.trim()
			.split(/\s+/)
			.filter(Boolean)
			.slice(-2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('') || '?'
	);
</script>

<span class={cn('relative inline-flex shrink-0', className)}>
	{#if src}
		<img
			{src}
			alt={name}
			class={cn('rounded-pill object-cover', sizes[size])}
		/>
	{:else}
		<span
			role="img"
			aria-label={name}
			class={cn(
				'flex items-center justify-center rounded-pill bg-mint-100 font-semibold text-green-700',
				sizes[size]
			)}
		>
			{initials}
		</span>
	{/if}
	{#if online}
		<span
			class="absolute right-0 bottom-0 size-3.5 rounded-pill border-2 border-white bg-green-leaf"
			role="status"
			aria-label="Đang trực tuyến"
		></span>
	{/if}
</span>
