<script lang="ts">
	interface Props {
		/** Dùng '72' cho empty state; mặc định 200×172 cho hero AI. */
		size?: 200 | 72;
		class?: string;
	}
	let { size = 200, class: className = '' }: Props = $props();
</script>

<!-- Minh họa chậu cây thông minh — mock DS v2 (board 02) -->
<svg
	width={size}
	height={size === 72 ? 72 : 172}
	viewBox="0 0 220 190"
	fill="none"
	class={className}
	aria-hidden="true"
	focusable="false"
>
	<ellipse cx="110" cy="172" rx="78" ry="12" fill="#EAF4FB" />
	<g fill="none" stroke="#9ED9B0" stroke-width="3" stroke-linecap="round">
		<path d="M44 52 V40 a10 10 0 0 1 10 -10 H66" />
		<path d="M154 30 H166 a10 10 0 0 1 10 10 V52" />
		<path d="M44 136 V148 a10 10 0 0 0 10 10 H66" />
		<path d="M176 136 V148 a10 10 0 0 1 -10 10 H154" />
	</g>
	<path d="M110 120 V86" stroke="#4C8A3A" stroke-width="3" stroke-linecap="round" />
	<path d="M110 100 C88 100 72 88 70 68 C92 66 108 78 110 100Z" fill="#5FAF4E" />
	<path d="M110 92 C128 92 144 80 148 58 C126 56 112 70 110 92Z" fill="#3F8F3A" />
	<path d="M110 84 C104 70 106 56 116 44 C124 58 120 72 110 84Z" fill="#7CC35A" />
	<circle cx="84" cy="80" r="3" fill="#F1D7C4" />
	<circle cx="92" cy="86" r="2.5" fill="#F1D7C4" />
	<path d="M80 118 H140 L134 160 H86Z" fill="#F28C5B" />
	<rect x="76" y="112" width="68" height="12" rx="4" fill="#F6A57E" />
	<path d="M83 136 H137 M85 148 H135" stroke="#E5784A" stroke-width="2" />
	<circle cx="152" cy="40" r="17" fill="#FFFFFF" stroke="#9ED9B0" stroke-width="2.5" />
	<path
		d="M146 40 a6 6 0 0 1 12 0 v3 a6 6 0 0 1 -12 0z"
		stroke="#3F8F3A"
		stroke-width="1.5"
		fill="#E4F5E8"
	/>
</svg>
