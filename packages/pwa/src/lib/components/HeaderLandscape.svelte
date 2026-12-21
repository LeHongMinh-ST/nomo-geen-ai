<script lang="ts">
	interface Props {
		class?: string;
	}
	const uid = $props.id();
	let { class: className = '' }: Props = $props();
	const gradientId = `ng-hdr-sky-${uid}`;
</script>

<!-- Phong cảnh header 390×250 đồng bộ mock Trang chủ / Hồ sơ vườn -->
<svg
	width="390"
	height="250"
	viewBox="0 0 390 250"
	fill="none"
	class={className}
	aria-hidden="true"
	preserveAspectRatio="xMidYMin slice"
	focusable="false"
>
	<defs>
		<linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#EEF7FC" />
			<stop offset="1" stop-color="#D3ECF8" />
		</linearGradient>
	</defs>
	<rect width="390" height="250" fill={`url(#${gradientId})`} />
	<circle cx="262" cy="62" r="34" fill="#FFF8DC" opacity="0.6" />
	<circle cx="262" cy="62" r="22" fill="#FFEFB8" />
	<g fill="#FFFFFF">
		<ellipse cx="62" cy="40" rx="50" ry="13" />
		<ellipse cx="88" cy="31" rx="26" ry="13" />
		<ellipse cx="318" cy="30" rx="54" ry="12" />
		<ellipse cx="342" cy="22" rx="26" ry="12" />
	</g>
	<g transform="translate(0 100)">
		<path
			d="M0 52 C50 30 95 26 140 40 C185 20 240 14 290 32 C330 22 365 24 390 30 V150 H0Z"
			fill="#CFE6D8"
		/>
		<path
			d="M0 74 C70 52 140 56 210 70 C270 58 330 52 390 62 V150 H0Z"
			fill="#B5D98E"
		/>
		<g>
			<rect x="50.5" y="58" width="3" height="12" fill="#8C6A3E" />
			<circle cx="52" cy="54" r="9" fill="#3F8F3A" />
			<rect x="68.5" y="58" width="3" height="9" fill="#8C6A3E" />
			<circle cx="70" cy="55" r="7" fill="#5FAF4E" />
			<rect x="302.5" y="52" width="3" height="12" fill="#8C6A3E" />
			<circle cx="304" cy="48" r="9" fill="#3F8F3A" />
			<rect x="320.5" y="53" width="3" height="9" fill="#8C6A3E" />
			<circle cx="322" cy="50" r="7" fill="#5FAF4E" />
		</g>
		<path d="M0 96 C90 84 200 86 390 92 V150 H0Z" fill="#D3E5A8" />
		<path
			d="M0 106 C100 96 220 98 390 103 M0 116 C110 107 230 109 390 114"
			fill="none"
			stroke="#BCD48A"
			stroke-width="2"
		/>
		<path
			d="M0 118 C40 110 80 112 120 117 C170 109 220 110 270 116 C320 110 360 111 390 114 V150 H0Z"
			fill="#7DBB48"
		/>
	</g>
</svg>
