<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title?: string;
		children: Snippet;
	}

	let { title, children }: Props = $props();
</script>

<section class="admin-panel">
	{#if title}
		<h2 class="admin-panel-title">{title}</h2>
	{/if}
	{@render children()}
</section>
