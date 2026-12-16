<script lang="ts">
	import { type IconName, iconPaths } from '#lib/icons/paths';

	interface Props {
		name: IconName;
		size?: number;
		strokeWidth?: number;
		fill?: string;
		class?: string;
		label?: string;
	}

	let {
		name,
		size = 20,
		strokeWidth = 1.75,
		fill = 'none',
		class: className = '',
		label
	}: Props = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill={fill}
	stroke="currentColor"
	stroke-width={strokeWidth}
	stroke-linecap="round"
	stroke-linejoin="round"
	class={className}
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	focusable="false"
>
	<path d={iconPaths[name]} />
</svg>
