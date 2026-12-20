<script lang="ts">
	import { asset } from '$app/paths';

	interface Props {
		width?: number;
		class?: string;
	}

	let { width = 180, class: className = '' }: Props = $props();
	const height = $derived(Math.round((width * 230) / 640));
</script>

<img
	src={asset('logo-nomogreen.webp')}
	{width}
	{height}
	alt="NomoGreen AI"
	class={className}
	style="display:block;max-width:100%;height:auto;"
/>
