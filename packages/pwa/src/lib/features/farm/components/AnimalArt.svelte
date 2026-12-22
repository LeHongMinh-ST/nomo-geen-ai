<svelte:options namespace="svg" />

<script lang="ts">
	import type { ArtKind } from '../overview-model';
	import WaterArt from './WaterArt.svelte';

	interface Props {
		x: number;
		/** Ground line the animal stands on; fish and shrimp float just above it. */
		y: number;
		kind: ArtKind;
		/** 0 newborn to 4 full grown. */
		level: number;
		scale?: number;
		/** Look to the left instead of the right. */
		flip?: boolean;
	}

	let { x, y, kind, level, scale = 1, flip = false }: Props = $props();

	const isYoungBird = $derived((kind === 'chicken' || kind === 'duck') && level <= 1);
	const size = $derived(scale * (isYoungBird ? 0.8 + level * 0.2 : 0.4 + level * 0.15));
	const buffalo = $derived(kind === 'buffalo');
	/** Coat, legs and ears, face, muzzle. */
	const coat = $derived(
		buffalo
			? ['#59606A', '#3F454D', '#68707A', '#A7AEB5']
			: ['#BB7741', '#96582C', '#C98750', '#F3D9C2'],
	);
</script>

<g data-art={kind} transform="translate({x} {y}) scale({flip ? -size : size} {size})">
	{#if isYoungBird}
		<path d="M-3 -4V0M4 -4V0" stroke="#E08A2E" stroke-width="2" stroke-linecap="round" />
		<circle cx="0" cy="-13" r="11" fill="#FFD45C" />
		<circle cx="7" cy="-25" r="8" fill="#FFDD78" />
		<path d="M-8 -15C-6 -8 2 -8 5 -14Z" fill="#F2B93B" />
		{#if kind === 'duck'}
			<path d="M13 -27C18 -27 21 -26 21 -24C21 -22 17 -21 13 -22Z" fill="#E08A2E" />
		{:else}
			<path d="M14 -27L20 -24L14 -22Z" fill="#E08A2E" />
		{/if}
		<circle cx="9" cy="-27" r="1.4" fill="#10261A" />
	{:else if kind === 'chicken'}
		<path d="M-5 -10V0M5 -10V0M-8 0H-2M2 0H8" stroke="#E08A2E" stroke-width="2.4" stroke-linecap="round" />
		<path d="M-10 -20C-26 -22 -30 -36 -22 -45C-18 -36 -12 -32 -4 -30Z" fill="#7A3F1E" />
		<ellipse cx="-1" cy="-20" rx="18" ry="13" fill="#C9743B" />
		<path d="M4 -30C6 -42 11 -49 18 -46C25 -42 21 -26 14 -14C6 -14 2 -20 4 -30Z" fill="#DB8A4E" />
		<path d="M11 -48C10 -55 15 -55 16 -51C18 -56 23 -54 22 -47Z" fill="#D63B2F" />
		<ellipse cx="22" cy="-34" rx="2.6" ry="4" fill="#D63B2F" />
		<path d="M23 -44L30 -40L23 -37Z" fill="#F0A93A" />
		<path d="M-14 -22C-12 -10 4 -10 7 -21C1 -26 -8 -27 -14 -22Z" fill="#A85A2A" />
		<circle cx="18" cy="-42" r="1.6" fill="#10261A" />
	{:else if kind === 'duck'}
		<path d="M-4 -8V0M5 -8V0M-4 0H1M5 0H10" stroke="#E08A2E" stroke-width="2.6" stroke-linecap="round" />
		<path d="M-28 -28C-20 -22 -8 -30 4 -28C18 -26 22 -12 11 -7C-2 -3 -22 -4 -28 -28Z" fill="#D9C39A" />
		<path d="M-14 -22C-6 -26 6 -24 8 -18C2 -10 -12 -10 -14 -22Z" fill="#B59A6B" />
		<path d="M5 -24C7 -32 7 -36 9 -41H19C19 -34 19 -27 16 -20Z" fill="#D9C39A" />
		<path d="M7 -33H19V-30H6Z" fill="#FFFFFF" />
		<path d="M7 -33C5 -46 11 -51 16 -50C22 -48 21 -38 19 -33Z" fill="#2F7D4A" />
		<path d="M20 -45C27 -45 31 -43 31 -40C30 -38 24 -38 20 -39Z" fill="#F0A93A" />
		<circle cx="15" cy="-44" r="1.6" fill="#FFFFFF" />
	{:else if kind === 'pig'}
		<path d="M-25 -24C-32 -26 -33 -34 -28 -33C-25 -32 -28 -28 -32 -30" fill="none" stroke="#E48686" stroke-width="2.2" stroke-linecap="round" />
		<path d="M-15 -10V0M-7 -8V0M9 -8V0M17 -10V0" stroke="#DE8C8C" stroke-width="6" />
		<ellipse cx="0" cy="-20" rx="25" ry="15" fill="#F4B0B0" />
		<path d="M14 -33L17 -44L25 -35ZM24 -35L31 -42L32 -31Z" fill="#E48686" />
		<circle cx="23" cy="-25" r="11.5" fill="#F7BCBC" />
		<ellipse cx="32" cy="-22" rx="4.6" ry="5.8" fill="#E48686" />
		<path d="M31.2 -23.500V-20.500M33.6 -23.500V-20.5" stroke="#A85454" stroke-width="1.4" stroke-linecap="round" />
		<circle cx="24" cy="-28" r="1.6" fill="#10261A" />
	{:else if kind === 'cattle' || buffalo}
		<path d="M-27 -32C-33 -28 -31 -18 -32 -12" fill="none" stroke={coat[1]} stroke-width="2.4" stroke-linecap="round" />
		<path d="M-20 -14V0M-12 -12V0M9 -12V0M17 -14V0" stroke={coat[1]} stroke-width="5.5" />
		<path d="M-27 -30C-27 -38 -20 -39 -12 -38H12C22 -38 26 -30 24 -20C22 -12 14 -11 6 -11H-16C-26 -11 -28 -18 -27 -30Z" fill={coat[0]} />
		{#if !buffalo}
			<path d="M-16 -38C-18 -28 -8 -24 -3 -30C0 -34 -2 -38 -4 -38Z" fill="#F3E3D0" />
		{/if}
		<path
			d={buffalo
				? 'M19 -46C6 -46 4 -55 10 -61M32 -46C45 -46 47 -55 41 -61'
				: 'M19 -48C15 -53 17 -57 19 -57M32 -48C36 -53 34 -57 32 -57'}
			fill="none"
			stroke={buffalo ? '#C9BFAE' : '#E9DCC6'}
			stroke-width={buffalo ? 4 : 3}
			stroke-linecap="round"
		/>
		<path d="M10 -44L19 -42L17 -37ZM41 -44L32 -42L34 -37Z" fill={coat[1]} />
		<path d="M17 -46C20 -50 31 -50 34 -46C35 -38 33 -28 26 -27C18 -28 16 -38 17 -46Z" fill={coat[2]} />
		<ellipse cx="25.5" cy="-30.5" rx="7" ry="4.6" fill={coat[3]} />
		<circle cx="21.5" cy="-41" r="1.6" fill="#10261A" />
		<circle cx="29.5" cy="-41" r="1.6" fill="#10261A" />
	{:else if kind === 'goose'}
		<path d="M-4 -8V0M5 -8V0M-4 0H1M5 0H10" stroke="#E08A2E" stroke-width="2.6" stroke-linecap="round" />
		<path d="M5 -20C11 -32 5 -42 8 -52H18C17 -42 22 -32 16 -18Z" fill="#DDE3DD" />
		<path d="M-29 -30C-20 -24 -8 -31 4 -28C19 -26 22 -12 11 -7C-2 -3 -23 -4 -29 -30Z" fill="#EDF0EB" stroke="#C3CCC4" stroke-width="1.2" />
		<path d="M-15 -22C-6 -26 6 -24 8 -18C2 -9 -13 -9 -15 -22Z" fill="#B9C4BB" />
		<circle cx="14" cy="-54" r="7" fill="#EDF0EB" stroke="#C3CCC4" stroke-width="1.2" />
		<path d="M18 -59C27 -58 31 -54 31 -51C28 -49 22 -49 18 -50Z" fill="#E98A2B" />
		<circle cx="15" cy="-55" r="1.5" fill="#10261A" />
	{:else if kind === 'goat'}
		<path d="M-14 -14V0M-7 -12V0M8 -12V0M14 -14V0" stroke="#A88B5E" stroke-width="4" />
		<path d="M-18 -28L-27 -35L-22 -22Z" fill="#A88B5E" />
		<ellipse cy="-22" rx="21" ry="11.5" fill="#D3BA90" />
		<path d="M8 -28L19 -47L30 -39L19 -15Z" fill="#D3BA90" />
		<path d="M21 -47C19 -57 11 -59 7 -53" fill="none" stroke="#6F5D45" stroke-width="3.4" stroke-linecap="round" />
		<path d="M19 -44L8 -41L18 -38Z" fill="#A88B5E" />
		<path d="M18 -47C24 -50 32 -45 37 -39C38 -35 33 -34 28 -35C22 -36 17 -41 18 -47Z" fill="#E0CBA6" />
		<path d="M27 -35L28 -25L33 -35Z" fill="#FFF7E8" />
		<circle cx="26" cy="-43" r="1.6" fill="#10261A" />
	{:else if kind === 'rabbit'}
		<circle cx="-20" cy="-12" r="5" fill="#FFFFFF" stroke="#D8CABB" />
		<path d="M7 -29C0 -44 4 -52 9 -48C13 -43 13 -36 12 -30ZM12 -30C11 -46 17 -53 20 -47C22 -40 20 -34 17 -29Z" fill="#BBA58D" />
		<path d="M9 -32C5 -41 6 -46 9 -44C11 -41 11 -36 11 -32Z" fill="#EFC4C0" />
		<ellipse cx="-4" cy="-13" rx="17" ry="13" fill="#CBB8A2" />
		<ellipse cx="-8" cy="-3" rx="10" ry="3.6" fill="#BBA58D" />
		<ellipse cx="10" cy="-2.5" rx="6" ry="3" fill="#BBA58D" />
		<circle cx="13" cy="-23" r="9.5" fill="#D6C5B1" />
		<circle cx="16" cy="-25" r="1.7" fill="#10261A" />
		<circle cx="22" cy="-22" r="1.8" fill="#E08A8A" />
	{:else}
		<WaterArt {kind} />
	{/if}
</g>
