<script lang="ts">
	import type { ErrorKind } from '../model';

	interface Props {
		kind: ErrorKind;
		status: number;
	}

	let { kind, status }: Props = $props();

	const stormy = $derived(kind === 'server');
	const sizes = [1, 0.9, 1.06];
	const row = (count: number, from: number, step: number, y: number, scale: number) =>
		Array.from({ length: count }, (_, i) => ({
			x: from + i * step,
			y,
			scale: scale * (sizes[i % sizes.length] ?? 1),
		}));

	// Spread by index, not at random, so the rain never bunches up or changes between renders.
	const drops = Array.from({ length: 48 }, (_, i) => ({
		x: 6 + ((i * 137) % 480),
		duration: 0.9 + ((i * 7) % 6) / 10,
		delay: -((i * 53) % 150) / 100,
		opacity: i % 3 === 0 ? 0.3 : 0.8,
	}));
</script>

{#snippet cloud(x: number, y: number, scale: number, fill: string)}
	<g transform="translate({x} {y}) scale({scale})" {fill}>
		<ellipse rx="45" ry="12" />
		<circle cx="-17" cy="-9" r="14" />
		<circle cx="4" cy="-15" r="19" />
		<circle cx="24" cy="-7" r="12" />
	</g>
{/snippet}

{#snippet palm(x: number, y: number, trunk: number, lean = 0)}
	<g transform="translate({x} {y}) rotate({lean})" fill="none" stroke-linecap="round" stroke-width="3.3">
		<path d="M0 0V{trunk}" stroke="#A8997D" stroke-width="3" />
		<path d="M-19 5Q-9 -4 0 -1.5Q9 -4 19 5" stroke="#3F8F3A" />
		<path d="M-15 -6C-11 -11 -4 -10 0 -1C4 -10 11 -11 15 -6" stroke="#58A846" />
		<path d="M-7 -14C-5 -19 -2 -14 0 -1C2 -14 5 -19 7 -14" stroke="#6CB556" />
	</g>
{/snippet}

{#snippet lettuce(x: number, y: number, scale: number, paired = false)}
	<g transform="translate({x} {y}) scale({scale})">
		<path
			d="M-35 -25C-38 -12 -30 -4 -22 -4C-14 -4 -8 -10 -10 -16ZM35 -25C38 -12 30 -4 22 -4C14 -4 8 -10 10 -16Z"
			fill="#3F8F3A"
		/>
		<path
			d="M-27 -43C-36 -30 -30 -14 -12 -13C-3 -13 -1 -22 -4 -29C-8 -40 -16 -45 -27 -43ZM27 -43C36 -30 30 -14 12 -13C3 -13 1 -22 4 -29C8 -40 16 -45 27 -43Z"
			fill="#58A846"
		/>
		{#if paired}
			<path d="M-11 -54C-27 -46 -26 -22 -5 -17C6 -22 10 -40 2 -49C-2 -52 -7 -54 -11 -54Z" fill="#73BB59" />
			<path d="M13 -51C-6 -46 -11 -27 0 -18C11 -14 22 -24 22 -36C22 -44 18 -50 13 -51Z" fill="#8CCB6C" />
		{:else}
			<path d="M0 -54C-17 -45 -18 -22 0 -17C18 -22 17 -45 0 -54Z" fill="#8FCE6F" />
		{/if}
		<g fill="none" stroke="#DDEDBF" stroke-linecap="round">
			<path
				d={paired
					? 'M0 0L-31 -21M0 0L-23 -38M0 0L-10 -47M0 0L10 -44M0 0L24 -37M0 0L31 -20'
					: 'M0 0L-31 -21M0 0L-22 -38M0 0V-48M0 0L22 -38M0 0L31 -21'}
				stroke-width="1.6"
				opacity="0.85"
			/>
			<path d="M0 -1L-13 -9M0 -1L-9 -14M0 -1L-3.5 -16M0 -1L3.5 -16M0 -1L9 -14M0 -1L13 -9" stroke-width="3.6" />
		</g>
	</g>
{/snippet}

{#snippet frontBed(y: number)}
	<path d="M-10 460V{y + 4}Q0 {y} 12 {y}H378Q390 {y} 400 {y + 4}V460Z" fill="#96714A" />
	<path d="M1 {y + 26}Q5 {y} 14 {y}H376Q385 {y} 389 {y + 26}Z" fill="#B08A5E" />
{/snippet}

{#snippet bed(y: number, height: number, inset: number)}
	<path
		d="M{inset} {y + height}C{inset + 4} {y + 2} {inset + 14} {y} {inset + 25} {y}H{365 - inset}C{376 - inset} {y} {386 - inset} {y + 2} {390 - inset} {y + height}Z"
		fill="#96714A"
	/>
	<path
		d="M{inset + 16} {y + height * 0.4}Q{inset + 22} {y} {inset + 32} {y}H{358 - inset}Q{368 - inset} {y} {374 - inset} {y + height * 0.4}Z"
		fill="#B08A5E"
	/>
	<path
		d="M{inset + 50} {y + height * 0.7}H{inset + 130}M230 {y + height * 0.76}H285"
		stroke="#B08A5E"
		stroke-width="1.5"
		stroke-linecap="round"
	/>
{/snippet}

{#snippet house()}
	<rect x="268" y="263" width="68" height="29" fill="#F6E2B3" />
	<path d="M260 264L274 242H330L344 264Z" fill="#CB6A4A" />
	<path d="M271 250H333M267 257H337" stroke="#B4573A" stroke-width="1.5" stroke-linecap="round" />
	<rect x="294" y="272" width="16" height="20" fill="#8C6A3E" />
	<path d="M276 270H287V280H276ZM317 270H328V280H317Z" fill={stormy ? '#FFE08A' : '#8FC4DD'} />
{/snippet}

<!-- Decorative: the garden behind the message; the code itself is repeated as text below it. -->
<svg aria-hidden="true" viewBox="0 0 390 456" preserveAspectRatio="xMidYMax slice">
	<defs>
		<linearGradient id="ng-error-sky" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color={stormy ? '#8FB3C3' : '#BFE2F3'} />
			<stop offset="1" stop-color={stormy ? '#BAD2DA' : '#CBE9F0'} />
		</linearGradient>
	</defs>
	<rect width="390" height="250" fill="url(#ng-error-sky)" />

	{#if stormy}
		{@render cloud(94, 104, 1.6, '#A9C2CE')}
		{@render cloud(314, 95, 1.6, '#A9C2CE')}
		{@render cloud(28, 74, 1.56, '#D3DFE5')}
		{@render cloud(380, 70, 1.47, '#D3DFE5')}
		{@render cloud(206, 86, 2.07, '#E6EFF2')}
	{:else}
		{@const sun = kind === 'missing' ? { x: 322, y: 104 } : { x: 318, y: 112 }}
		<circle cx={sun.x} cy={sun.y} r="34" fill="#F3EECD" />
		<circle cx={sun.x} cy={sun.y} r="22" fill="#FFE49A" />
		{@render cloud(kind === 'missing' ? 172 : 176, kind === 'missing' ? 92 : 88, 1, '#FCFEFE')}
	{/if}

	<text
		x="195"
		y="259"
		text-anchor="middle"
		font-size="167"
		font-weight="700"
		fill="#FFFFFF"
		opacity={stormy ? 0.95 : 1}>{status}</text
	>

	<path
		d="M0 250C50 225 100 228 146 244C190 221 240 217 300 240C330 227 365 227 390 233V456H0Z"
		fill={stormy ? '#A9C9B6' : '#CFE6D3'}
	/>
	<path
		d="M0 272C50 256 150 258 214 268C270 257 340 260 390 268V456H0Z"
		fill={stormy ? '#93BE86' : '#B5D98E'}
	/>
	<path d="M0 290Q195 275 390 290V456H0Z" fill={stormy ? '#7FB162' : '#9CCB6B'} />

	{#if kind === 'request'}
		{@render palm(250, 246, 50)}
		{@render house()}
		{@render palm(364, 224, 72)}
		<path d="M226 404C231 378 240 368 252 368H400V404Z" fill="#B08A5E" />
		<path d="M214 460C220 412 230 398 242 398H400V460Z" fill="#96714A" />
		{@render lettuce(276, 385, 0.93, true)}
		{@render lettuce(350, 385, 1, true)}

		<ellipse cx="54" cy="402" rx="50" ry="11" fill="#7DBAD0" />
		<ellipse cx="50" cy="400" rx="36" ry="7" fill="#BAE0EC" />
		<path
			d="M82 352C60 360 42 378 35 394M86 356C68 364 52 384 48 398M90 360C76 368 66 384 62 396M93 364C84 370 80 384 76 398"
			fill="none"
			stroke="#9FD3E6"
			stroke-width="3.5"
			stroke-linecap="round"
			stroke-dasharray="9 9"
		/>
		<path d="M95 332L132 333.7L139 353L92.5 344.3Z" fill="#6FA9C0" />
		<path d="M88.7 323.7L97 325.5L90.3 354.5L82 352.8Z" fill="#4F8CA8" />
		<path
			d="M134.5 309C128 291 142 278.5 157 278.5C166 279 173 284 176 291M188 290C204 284 220 290 220.5 305C220.5 311 217 317 214 320.5"
			fill="none"
			stroke="#4F8CA8"
			stroke-width="7"
			stroke-linecap="round"
		/>
		<path d="M126 319L189 291L217 347Q219 353 213 356L157 380.5Q150 382.5 147.5 376Z" fill="#86BBD1" />
		<path d="M167 301L189 291L217 347Q219 353 213 356L198 362.5Z" fill="#6FA9C0" />
		<path d="M121.3 313.7L187.2 284.5L190.3 292L124.7 320.8Z" fill="#4F8CA8" />
	{:else if kind === 'missing'}
		{@render palm(28, 232, 60)}
		{@render palm(362, 218, 74)}
		{@render bed(316, 11, 14)}
		{#each row(13, 50, 24.2, 319.5, 0.34) as item (item.x)}
			{@render lettuce(item.x, item.y, item.scale)}
		{/each}
		{@render frontBed(388)}
		{@render lettuce(118, 397, 0.93, true)}
		{@render lettuce(50, 397, 1, true)}
		{@render lettuce(272, 397, 0.93, true)}
		{@render lettuce(340, 397, 1, true)}
		<ellipse cx="195" cy="397" rx="36" ry="8.5" fill="#7B5C39" />
		<path d="M160 400C164 410 226 410 230 400" fill="none" stroke="#C9A678" stroke-width="4" stroke-linecap="round" />
		<rect x="191" y="330" width="8" height="66" fill="#8C6A3E" />
		<g transform="translate(195 315) rotate(-3.7)">
			<rect x="-45" y="-27" width="90" height="54" rx="7" fill="#C79A62" />
			<path d="M-36 -14H4M11 14H36" stroke="#AD8250" stroke-width="2.4" stroke-linecap="round" />
			<text y="13.5" text-anchor="middle" font-size="38" font-weight="700" fill="#5C4326">?</text>
		</g>
	{:else}
		{@render palm(237, 235, 62, -8)}
		{@render house()}
		{@render palm(355, 213, 84, -8)}
		{@render bed(318, 11, 16)}
		{#each row(13, 52, 23.8, 321.5, 0.34) as item (item.x)}
			{@render lettuce(item.x, item.y, item.scale)}
		{/each}
		{@render bed(346, 16, 0)}
		{#each row(10, 36, 35.3, 350, 0.52) as item (item.x)}
			{@render lettuce(item.x, item.y, item.scale)}
		{/each}
		<g stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" data-testid="rain">
			{#each drops as drop, index (index)}
				<path
					class="drop"
					d="M{drop.x} 98l-5 18"
					opacity={drop.opacity}
					style:animation-duration="{drop.duration}s"
					style:animation-delay="{drop.delay}s"
				/>
			{/each}
		</g>
		{@render frontBed(392)}
		{#each row(7, 20, 58.3, 396.5, 0.82) as item (item.x)}
			{@render lettuce(item.x, item.y, item.scale)}
		{/each}
		<!-- The tunnel keeps the front bed dry, so it is drawn over the rain. -->
		<path
			d="M20 397V366C20 352 50 332 195 332C340 332 370 352 370 366V397"
			fill="#FFFFFF"
			fill-opacity="0.42"
			stroke="#FFFFFF"
			stroke-width="3"
		/>
		<path d="M90 348V397M160 339V397M230 339V397M300 348V397" stroke="#FFFFFF" stroke-width="2" opacity="0.8" />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	.drop {
		animation: fall linear infinite;
	}
	/* Same slant as the drop itself: 5 across for every 18 down. */
	@keyframes fall {
		from {
			transform: translate(0, 0);
		}
		to {
			transform: translate(-80px, 288px);
		}
	}
	/* Paused rather than removed: the rain stays in the picture, standing still. */
	@media (prefers-reduced-motion: reduce) {
		.drop {
			animation-play-state: paused;
		}
	}
</style>
