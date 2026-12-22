<script lang="ts">
	import { type ArtKind, isPlantArt, isWaterArt } from '../overview-model';
	import AnimalArt from './AnimalArt.svelte';
	import PlantArt from './PlantArt.svelte';

	interface Props {
		kind?: ArtKind;
	}

	let { kind = 'leafy' }: Props = $props();

	const rows = [
		{ y: 214, step: 32, scale: 0.27 },
		{ y: 231, step: 42, scale: 0.37 },
		{ y: 252, step: 56, scale: 0.5 },
	];
	const herd = [
		{ x: 40, y: 236, scale: 0.62, flip: false },
		{ x: 122, y: 228, scale: 0.54, flip: true },
		{ x: 196, y: 240, scale: 0.66, flip: false },
		{ x: 280, y: 230, scale: 0.56, flip: true },
		{ x: 350, y: 240, scale: 0.64, flip: true },
	];
	const shoal = [
		{ x: 62, y: 238, scale: 0.46, flip: false },
		{ x: 138, y: 252, scale: 0.58, flip: true },
		{ x: 206, y: 238, scale: 0.46, flip: false },
		{ x: 270, y: 253, scale: 0.6, flip: false },
		{ x: 334, y: 240, scale: 0.48, flip: true },
	];
	const palms = [
		{ x: 250, y: 202, scale: 0.9 },
		{ x: 364, y: 202, scale: 1.15 },
	];
</script>

<!-- Decorative: the garden behind the title, drawn for what grows here. -->
<svg
	aria-hidden="true"
	viewBox="0 -44 390 324"
	preserveAspectRatio="xMidYMax slice"
	style="position: absolute; inset: 0; width: 100%; height: 100%"
>
	<defs>
		<linearGradient id="ng-farm-sky" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#CDE8F5" />
			<stop offset="1" stop-color="#EEF7F3" />
		</linearGradient>
	</defs>
	<rect y="-44" width="390" height="324" fill="url(#ng-farm-sky)" />
	<g fill="#FFFFFF" opacity="0.8">
		<ellipse cx="236" cy="58" rx="36" ry="7" />
		<ellipse cx="222" cy="52" rx="17" ry="8" />
		<ellipse cx="306" cy="146" rx="34" ry="7" />
		<ellipse cx="322" cy="140" rx="17" ry="8" />
	</g>
	<circle cx="230" cy="172" r="26" fill="#FFF3CB" />
	<circle cx="230" cy="172" r="17" fill="#FFE7A0" />
	<path d="M0 186C50 164 95 162 140 180C190 158 250 160 290 176C330 164 365 166 390 172V280H0Z" fill="#CFE6D3" />
	<path d="M0 202C80 188 160 190 230 198C290 190 350 192 390 198V280H0Z" fill="#B5D98E" />
	<g>
		<rect x="268" y="184" width="68" height="28" fill="#F6E2B3" />
		<path d="M260 185L274 162H330L344 185Z" fill="#CB6A4A" />
		<rect x="294" y="192" width="16" height="20" fill="#8C6A3E" />
		<rect x="276" y="190" width="11" height="10" fill="#8FC4DD" />
		<rect x="317" y="190" width="11" height="10" fill="#8FC4DD" />
	</g>
	{#each palms as palm (palm.x)}
		<g
			transform="translate({palm.x} {palm.y + 10}) scale({palm.scale})"
			fill="none"
			stroke-linecap="round"
		>
			<path d="M0 0V-58" stroke="#A8937A" stroke-width="3" />
			<path d="M0 -58C-8 -68 -16 -66 -20 -56M0 -58C8 -68 16 -66 20 -56" stroke="#3F8F3A" stroke-width="4" />
			<path d="M0 -58C-4 -72 -10 -74 -14 -70M0 -58C4 -72 10 -74 14 -70" stroke="#5FAF4E" stroke-width="4" />
		</g>
	{/each}
	<g fill="#5FAF4E">
		<circle cx="8" cy="206" r="17" />
		<circle cx="32" cy="210" r="12" />
		<circle cx="384" cy="210" r="12" />
	</g>
	<rect y="204" width="390" height="76" fill="#9CCB6B" />
	{#if isWaterArt(kind)}
		<path d="M-8 236C10 212 90 210 195 210C300 210 380 212 398 236V280H-8Z" fill="#8A6B45" />
		<path d="M-8 240C12 218 94 215 195 215C296 215 378 218 398 240V280H-8Z" fill="#9FD0E4" />
		<path d="M-8 258C60 246 130 252 195 250C270 247 330 252 398 256V280H-8Z" fill="#86C0D8" />
		{#each shoal as item (item.x)}
			<AnimalArt x={item.x} y={item.y} {kind} level={4} scale={item.scale} flip={item.flip} />
		{/each}
		<g fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" opacity="0.75">
			<path d="M30 226H62M96 222H128M232 222H268M300 227H326M168 230H184" />
		</g>
	{:else if !isPlantArt(kind)}
		<g fill="none" stroke="#C49A66" stroke-width="3.5" stroke-linecap="round">
			<path d="M0 206H390M0 215H390" />
			<path d="M16 200V220M58 200V220M100 200V220M142 200V220M184 200V220M226 200V220M268 200V220M310 200V220M352 200V220" />
		</g>
		{#each herd as item (item.x)}
			<AnimalArt x={item.x} y={item.y + 8} {kind} level={4} scale={item.scale} flip={item.flip} />
		{/each}
	{:else}
		{#each rows as row (row.y)}
			<rect x="-6" y={row.y - 3} width="402" height={14 * row.scale + 4} rx="6" fill="#A97C50" />
			{#each { length: Math.ceil(390 / row.step) } as _, index (index)}
				<PlantArt x={row.step / 2 + index * row.step} y={row.y} level={4} {kind} scale={row.scale} />
			{/each}
		{/each}
	{/if}
</svg>
