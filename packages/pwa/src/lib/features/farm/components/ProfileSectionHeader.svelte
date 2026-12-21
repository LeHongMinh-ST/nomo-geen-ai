<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		id?: string;
		number: number;
		title: string;
		children?: Snippet;
	}

	let { id, number, title, children }: Props = $props();
</script>

<header style="display: flex; justify-content: space-between; align-items: center; gap: 10px">
	<span style="display: flex; align-items: center; gap: 10px; min-width: 0">
		<span
			style="width: 26px; height: 26px; border-radius: 999px; background: #E4F5E8; color: #1B7A34; font-size: 13px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0">{number}</span
		>
		<h2 {id} style="margin: 0; font-size: 19px; line-height: 26px; font-weight: 600">{title}</h2>
	</span>
	{#if children}
		{@render children()}
	{/if}
</header>
