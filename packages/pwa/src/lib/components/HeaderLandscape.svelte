<script lang="ts">
	interface Props {
		class?: string;
	}
	const uid = $props.id();
	let { class: className = '' }: Props = $props();
	const gradientId = `ng-hdr-sky-${uid}`;
</script>

<!-- Phong cảnh header Trang chủ 390×200 — mock DS v2 -->
<svg
	width="390"
	height="200"
	viewBox="0 0 390 200"
	fill="none"
	class={className}
	aria-hidden="true"
	preserveAspectRatio="xMidYMid slice"
	focusable="false"
>
	<defs>
		<linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#F7FBFC" />
			<stop offset="1" stop-color="#DDF1F8" />
		</linearGradient>
	</defs>
	<rect width="390" height="200" fill={`url(#${gradientId})`} />
	<g fill="#FFFFFF">
		<ellipse cx="60" cy="40" rx="48" ry="13" />
		<ellipse cx="84" cy="31" rx="26" ry="13" />
		<ellipse cx="320" cy="30" rx="52" ry="12" />
		<ellipse cx="344" cy="22" rx="26" ry="12" />
	</g>
	<path
		d="M0 130 C60 104 110 108 160 122 C210 100 270 96 320 114 C350 108 375 110 390 112 V200 H0Z"
		fill="#E8E2B6"
	/>
	<path
		d="M0 150 C70 132 130 136 200 146 C260 134 330 130 390 142 V200 H0Z"
		fill="#D3E5A8"
	/>
	<path
		d="M0 180 L0 150 q10 -11 21 0 q10 -13 19 0 q12 -9 25 0 q10 -8 19 0 q9 -13 18 0 q13 -11 26 0 q9 -10 18 0 q13 -15 26 0 q12 -11 23 0 q10 -8 20 0 q11 -10 22 0 q9 -11 18 0 q11 -10 22 0 q10 -11 20 0 q11 -12 22 0 q10 -16 19 0 q12 -13 23 0 q13 -10 26 0 q10 -10 20 0 L390 180 Z"
		fill="#7DBB48"
		transform="translate(0 10)"
	/>
	<rect y="186" width="390" height="14" fill="#BBD58C" />
</svg>
