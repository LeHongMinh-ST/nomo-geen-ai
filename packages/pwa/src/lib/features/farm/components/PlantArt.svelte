<svelte:options namespace="svg" />

<script lang="ts">
	import type { ArtKind } from '../overview-model';

	interface Props {
		x: number;
		/** Ground line the plant stands on. */
		y: number;
		/** 0 seeds, 1 sprout, 2 seedling, 3 young, 4 full grown. */
		level: number;
		kind?: ArtKind;
		scale?: number;
	}

	let { x, y, level, kind = 'leafy', scale = 1 }: Props = $props();

	const heights = [0, 17, 30, 40, 50];
	const angles = [[], [-55, 55], [-50, 50, 0], [-54, 54, -27, 27, 0], [-62, 62, -42, 42, -20, 20, 0]];
	const greens = ['#4E9A3E', '#5FAF4E', '#7CC35A'];
	const slim = $derived(kind === 'slim');
	const height = $derived(heights[level] ?? 52);
	const width = $derived(height * (slim ? 0.16 : 0.3));
	const leaves = $derived(angles[level] ?? []);
	const leaf = $derived(
		`M0 0C${-width} ${-height * 0.35} ${-width * 1.15} ${-height * 0.8} 0 ${-height}C${width * 1.15} ${-height * 0.8} ${width} ${-height * 0.35} 0 0Z`,
	);
	// Every crop starts as seeds and a sprout; only then does it take its own shape.
	const generic = $derived(level === 0 || kind === 'leafy' || slim || (level === 1 && kind !== 'mushroom'));
	const size = $derived(scale * ([1, 0.4, 0.55, 0.78, 1][level] ?? 1));
	const bearing = $derived(level >= 3);
	const petals = [0, 72, 144, 216, 288];
</script>

{#snippet blob(cx: number, cy: number, r: number, tone: number)}
	<circle {cx} {cy} {r} fill={greens[tone]} />
{/snippet}

{#snippet fruit(cx: number, cy: number)}
	<g transform="translate({cx} {cy})">
		{#if kind === 'tomato'}
			<circle r="5.4" fill="#E2402F" />
			<path d="M-3 -5L0 -3L3 -5" fill="none" stroke="#2F7D32" stroke-width="1.6" stroke-linecap="round" />
		{:else if kind === 'chili'}
			<path d="M-2.6 -6H2.600C3.5 0 2 6 -1.5 9C-1 4 -3.5 0 -2.6 -6Z" fill="#DB2C1F" />
			<path d="M0 -6V-9" stroke="#2F7D32" stroke-width="1.6" stroke-linecap="round" />
		{:else if kind === 'eggplant'}
			<ellipse cy="2" rx="4.6" ry="8" fill="#6A3D9A" />
			<path d="M-4 -4H4L0 -9Z" fill="#2F7D32" />
		{:else if kind === 'cucumber'}
			<rect x="-3.6" y="-8" width="7.2" height="19" rx="3.6" fill="#1F6B2C" stroke="#D3EBAA" stroke-width="1.2" />
		{:else if kind === 'citrus'}
			<circle r="4.8" fill="#F28C1E" />
		{:else if kind === 'mango'}
			<ellipse rx="4" ry="5.6" fill="#F7C83E" transform="rotate(18)" />
		{:else}
			<circle cx="-2.6" r="3" fill="#D7322B" />
			<circle cx="2.6" cy="1.5" r="3" fill="#B9231D" />
		{/if}
	</g>
{/snippet}

<g data-art={kind} transform="translate({x} {y}) scale({generic ? scale : size})">
	{#if level === 0}
		<ellipse cx="-9" cy="-2" rx="3" ry="2" fill="#5C4326" />
		<ellipse cx="0" cy="-4" rx="3" ry="2" fill="#5C4326" />
		<ellipse cx="9" cy="-2" rx="3" ry="2" fill="#5C4326" />
	{:else if generic}
		{#each leaves as angle, index (angle)}
			<g transform="rotate({angle})">
				<path d={leaf} fill={greens[Math.min(2, Math.floor((index * 3) / leaves.length))]} />
				<path
					d="M0 -2V{-height * 0.72}"
					stroke="#DDF0CF"
					stroke-width={slim ? 0.8 : 1.4}
					stroke-linecap="round"
				/>
			</g>
		{/each}
	{:else if kind === 'tomato' || kind === 'chili' || kind === 'eggplant' || kind === 'cucumber'}
		<path d="M0 0V-55" stroke="#B08A5A" stroke-width="2.6" stroke-linecap="round" />
		{@render blob(-11, -17, 10, 0)}
		{@render blob(11, -20, 11, 0)}
		{@render blob(-9, -33, 10, 1)}
		{@render blob(9, -38, 10, 1)}
		{@render blob(0, -46, 8, 2)}
		{#if bearing}
			{@render fruit(-12, -14)}
			{@render fruit(11, -17)}
			{@render fruit(-7, -31)}
			{@render fruit(9, -36)}
		{/if}
	{:else if kind === 'citrus' || kind === 'mango' || kind === 'coffee'}
		<path d="M-3.5 0L-2 -26H2L3.5 0Z" fill="#8C6A3E" />
		{@render blob(-14, -28, 12, 0)}
		{@render blob(14, -28, 12, 0)}
		{@render blob(0, -30, 13, 1)}
		{@render blob(-8, -42, 12, 1)}
		{@render blob(9, -42, 12, 1)}
		{@render blob(0, -49, 9, 2)}
		{#if bearing}
			{@render fruit(-16, -25)}
			{@render fruit(0, -25)}
			{@render fruit(16, -26)}
			{@render fruit(-9, -39)}
			{@render fruit(9, -41)}
		{/if}
	{:else if kind === 'banana'}
		<path d="M-4.5 0L-2.5 -36H2.500L4.5 0Z" fill="#A9C56B" />
		<path d="M0 -34C-8 -54 -26 -54 -32 -34C-22 -42 -12 -42 0 -34ZM0 -34C8 -54 26 -54 32 -34C22 -42 12 -42 0 -34Z" fill="#4E9A3E" />
		<path d="M0 -34C-14 -40 -24 -34 -26 -20C-18 -28 -10 -32 0 -34ZM0 -34C-10 -48 -8 -58 0 -64C8 -58 10 -48 0 -34Z" fill="#7CC35A" />
		{#if bearing}
			<path d="M4 -33C9 -32 11 -28 11 -24" fill="none" stroke="#6E8B3D" stroke-width="2" />
			<path d="M7 -27C5 -21 6 -16 9 -13M11 -26V-11M15 -27C18 -21 17 -16 14 -13" fill="none" stroke="#F4C430" stroke-width="4" stroke-linecap="round" />
		{/if}
	{:else if kind === 'rice'}
		<g fill="none" stroke-linecap="round" stroke-width="2.6">
			<path d="M-3 0C-6 -16 -16 -28 -26 -30M3 0C6 -16 16 -28 26 -30M0 0V-44" stroke="#4E9A3E" />
			<path d="M-2 0C-4 -22 -8 -38 -14 -46M2 0C4 -22 8 -38 14 -46" stroke="#7CC35A" />
			{#if bearing}
				<path d="M-14 -46C-19 -53 -26 -50 -28 -40M14 -46C19 -53 26 -50 28 -40M0 -44C1 -54 8 -56 11 -47" stroke="#E0AE2C" stroke-width="5" stroke-dasharray="0.1 4.6" />
			{/if}
		</g>
	{:else if kind === 'corn'}
		<path d="M0 0V-54" stroke="#5FAF4E" stroke-width="4" stroke-linecap="round" />
		<path d="M0 -10C-10 -26 -20 -28 -27 -18C-18 -20 -10 -16 0 -6ZM0 -18C10 -34 20 -36 27 -26C18 -28 10 -24 0 -14Z" fill="#4E9A3E" />
		<path d="M0 -32C-8 -46 -17 -48 -23 -40C-15 -41 -8 -38 0 -28ZM0 -38C7 -50 15 -53 21 -47C14 -47 7 -43 0 -34Z" fill="#7CC35A" />
		{#if bearing}
			<g transform="translate(6 -25) rotate(18)">
				<ellipse rx="5" ry="10.5" fill="#F6C52F" />
				<path d="M-5.5 0C-5 9 5 9 5.5 0C6 14 -6 14 -5.5 0Z" fill="#8CC96A" />
			</g>
			<path d="M0 -54V-63M0 -54L-6 -61M0 -54L6 -61" stroke="#D9B45B" stroke-width="2" stroke-linecap="round" />
		{/if}
	{:else if kind === 'melon' || kind === 'pumpkin'}
		{@render blob(-22, -11, 11, 0)}
		{@render blob(22, -11, 11, 0)}
		{@render blob(-10, -21, 11, 1)}
		{@render blob(11, -22, 11, 1)}
		{#if bearing && kind === 'melon'}
			<ellipse cy="-13" rx="19" ry="13" fill="#2F7D3A" />
			<path d="M-11 -23C-16 -17 -16 -9 -11 -3M0 -26C-3 -18 -3 -8 0 0M11 -23C16 -17 16 -9 11 -3" fill="none" stroke="#A6D67E" stroke-width="2.4" />
		{:else if bearing}
			<path d="M0 -24C1 -29 4 -31 7 -31" fill="none" stroke="#5B7F33" stroke-width="3" stroke-linecap="round" />
			<ellipse cy="-12" rx="19" ry="13" fill="#EE8B2C" />
			<path d="M-9 -23C-14 -17 -14 -7 -9 -1M0 -25V1M9 -23C14 -17 14 -7 9 -1" fill="none" stroke="#C96A18" stroke-width="1.8" />
		{/if}
	{:else if kind === 'carrot'}
		<g fill="none" stroke-linecap="round" stroke-width="4">
			<path d="M0 -20C-6 -34 -14 -40 -20 -40M0 -20C6 -34 14 -40 20 -40" stroke="#4E9A3E" />
			<path d="M0 -20C-2 -36 -7 -46 -11 -50M0 -20C2 -36 7 -46 11 -50M0 -20V-54" stroke="#7CC35A" />
		</g>
		<path d="M-9 -18C-9 -24 9 -24 9 -18C8 -8 4 -1 0 2C-4 -1 -8 -8 -9 -18Z" fill="#F0842B" />
		<path d="M-6 -14H0M2 -9H6" stroke="#C8641A" stroke-width="1.6" stroke-linecap="round" />
	{:else if kind === 'cabbage'}
		<path d="M-4 0C-26 0 -32 -18 -24 -30C-16 -26 -8 -14 -4 0ZM4 0C26 0 32 -18 24 -30C16 -26 8 -14 4 0Z" fill="#4E9A3E" />
		<circle cy="-20" r="18" fill="#A5D688" />
		<path d="M0 -3V-34M0 -12L-11 -22M0 -12L11 -22M0 -22L-8 -31M0 -22L8 -31" fill="none" stroke="#E6F5D8" stroke-width="1.8" stroke-linecap="round" />
		<path d="M-6 0C-20 -4 -20 -16 -17 -24C-8 -20 0 -10 6 0Z" fill="#7CC35A" />
	{:else if kind === 'flower'}
		<path d="M0 0V-40M0 0C-4 -14 -12 -22 -16 -26M0 0C4 -14 12 -22 16 -28" fill="none" stroke="#4E9A3E" stroke-width="2.6" stroke-linecap="round" />
		<path d="M0 -8C-12 -8 -16 -14 -17 -18C-8 -18 -2 -14 0 -8ZM0 -8C12 -8 16 -14 17 -18C8 -18 2 -14 0 -8Z" fill="#7CC35A" />
		{#each [[0, -44, 1], [-17, -29, 0.78], [17, -31, 0.78]] as [cx, cy, zoom] (cx)}
			<g transform="translate({cx} {cy}) scale({bearing ? zoom : zoom * 0.5})">
				{#each petals as angle (angle)}
					<ellipse cy="-7" rx="5" ry="6.5" fill="#EC6A9C" transform="rotate({angle})" />
				{/each}
				<circle r="4.4" fill="#FFD45C" />
			</g>
		{/each}
	{:else}
		<path d="M-20 0C-19 -8 -19 -10 -20 -16H-10C-11 -10 -11 -8 -10 0ZM12 0C13 -6 13 -8 12 -12H20C19 -8 19 -6 20 0ZM-6 0C-4 -12 -4 -18 -5 -28H7C6 -18 6 -12 8 0Z" fill="#F1E2C6" />
		<path d="M-28 -15C-26 -29 -4 -29 -2 -15ZM6 -11C8 -22 25 -22 27 -11Z" fill="#A9713F" />
		<path d="M-17 -26C-14 -48 16 -48 19 -26Z" fill="#C4874E" />
		<path d="M-6 -36H-5M4 -39H5M9 -32H10" stroke="#F1E2C6" stroke-width="3.6" stroke-linecap="round" />
	{/if}
</g>
