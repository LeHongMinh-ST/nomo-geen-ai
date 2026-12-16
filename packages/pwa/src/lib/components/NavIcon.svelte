<script lang="ts">
	import { navIconPaths, type NavIconName } from '#lib/icons/paths';

	interface Props {
		name: NavIconName;
		size?: number;
		class?: string;
	}

	let { name, size = 30, class: className = '' }: Props = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 32 32"
	fill="none"
	stroke-width="1.5"
	stroke-linecap="round"
	stroke-linejoin="round"
	class={className}
	aria-hidden="true"
	focusable="false"
>
	<path d={navIconPaths[name].base} stroke="currentColor" />
	<path
		d={navIconPaths[name].leaf}
		stroke="var(--color-green-500)"
		fill="var(--color-mint-100)"
	/>
</svg>
