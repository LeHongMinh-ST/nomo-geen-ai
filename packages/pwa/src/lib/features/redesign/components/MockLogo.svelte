<script lang="ts">
	interface Props {
		width?: number;
		height?: number;
		class?: string;
	}

	let { width = 244, height = 39, class: className = '' }: Props = $props();
</script>

<svg
	{width}
	{height}
	viewBox="0 0 300 48"
	role="img"
	aria-label="NomoGreen AI"
	class={className}
>
	<circle cx="24" cy="24" r="22" fill="#6AAE4F" />
	<path
		d="M15 33 V15 L33 33 V15"
		fill="none"
		stroke="#FFFFFF"
		stroke-width="4"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
	<text x="56" y="31" font-family="Be Vietnam Pro, sans-serif" font-size="24" font-weight="800"
		><tspan fill="#2F5FA8">NOMO</tspan> <tspan fill="#6AAE4F">GREEN</tspan> <tspan fill="#33432F"
			>AI</tspan
		></text
	>
</svg>
