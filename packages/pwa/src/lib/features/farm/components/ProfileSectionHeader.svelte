<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		id?: string;
		title: string;
		children?: Snippet;
	}

	let { id, title, children }: Props = $props();
</script>

<header style="display: flex; justify-content: space-between; align-items: center; gap: 10px">
	<h2 {id} style="margin: 0; font-size: 18px; line-height: 25px; font-weight: 600">{title}</h2>
	{@render children?.()}
</header>
