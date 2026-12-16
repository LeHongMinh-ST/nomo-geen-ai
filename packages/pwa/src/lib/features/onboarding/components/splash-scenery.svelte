<script lang="ts">
	interface Props {
		class?: string;
	}

	let { class: className = '' }: Props = $props();
</script>

<!-- Đồi cỏ dưới màn splash — cùng bảng màu phong cảnh DESIGN.md / Phụ lục B -->
<svg
	viewBox="0 0 390 126"
	fill="none"
	class={className}
	preserveAspectRatio="xMidYMax slice"
	aria-hidden="true"
	focusable="false"
>
	<path
		d="M0 72 C52 46 107 44 160 58 C220 34 286 32 340 48 C360 53 376 54 390 46 V126 H0Z"
		fill="#EFE4C2"
	/>
	<path
		d="M0 82 C64 60 130 60 196 76 C258 58 318 58 390 72 V126 H0Z"
		fill="#E8DCB4"
		opacity="0.7"
	/>
	<path
		d="M0 105 q11 -12 22 0 q10 -13 20 0 q12 -11 24 0 q10 -12 20 0 q11 -13 22 0 q10 -12 20 0 q12 -11 24 0 q10 -13 20 0 q11 -12 22 0 q11 -12 22 0 q10 -12 20 0 q12 -12 24 0 q10 -12 20 0 q11 -13 22 0 q11 -11 22 0 q10 -12 20 0 q12 -12 24 0 V126 H0Z"
		fill="#7DBB48"
	/>
	<path
		d="M0 118 q14 -8 28 0 q12 -8 24 0 q14 -8 28 0 q12 -8 24 0 q14 -8 28 0 q12 -8 24 0 q14 -8 28 0 q12 -8 24 0 q14 -8 28 0 q12 -8 24 0 q14 -8 28 0 q12 -8 24 0 q14 -8 28 0 q12 -8 24 0 V126 H0Z"
		fill="#8CC441"
		opacity="0.55"
	/>
</svg>
