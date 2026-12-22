<svelte:options namespace="svg" />

<script lang="ts">
	import type { ArtKind } from '../overview-model';

	/** Fish and other pond animals; AnimalArt places and sizes them. */
	let { kind }: { kind: ArtKind } = $props();

	const colors = $derived(
		kind === 'carp' ? ['#E08A3C', '#C96F28', '#F7C992'] : ['#6D8290', '#526673', '#C9D5DB'],
	);
</script>

{#if kind === 'shrimp'}
	<path d="M24 -26C32 -34 38 -34 42 -30M24 -24C34 -28 40 -24 42 -20" fill="none" stroke="#C85F35" stroke-width="1.4" stroke-linecap="round" />
	<path d="M-8 -14L-10 -7M-1 -16L-2 -8M6 -16L7 -8M13 -16L16 -9" stroke="#C85F35" stroke-width="2" stroke-linecap="round" />
	<path d="M-20 -14L-32 -8L-28 -2L-17 -6L-12 -1L-11 -12Z" fill="#D9703F" />
	<path d="M-21 -11C-27 -30 -8 -40 10 -36C21 -34 28 -28 30 -22C22 -15 8 -14 -2 -17C-9 -19 -12 -15 -11 -9Z" fill="#F0905F" />
	<path d="M-19 -24L-11 -18M-9 -33L-4 -19M3 -36L4 -17" fill="none" stroke="#C85F35" stroke-width="1.6" stroke-linecap="round" />
	<circle cx="21" cy="-26" r="2" fill="#10261A" />
{:else if kind === 'catfish'}
	<path d="M-20 -18L-36 -29L-32 -18L-36 -7Z" fill="#46545C" />
	<path d="M-6 -27L0 -37L8 -28Z" fill="#46545C" />
	<path d="M-25 -18C-10 -31 14 -33 28 -23C33 -18 29 -11 20 -9C4 -5 -12 -9 -25 -18Z" fill="#5F6F78" />
	<path d="M-18 -14C-4 -9 16 -10 30 -16C27 -10 22 -9 18 -8C4 -5 -10 -8 -18 -14Z" fill="#D5DDDF" />
	<path d="M28 -20C35 -21 39 -25 41 -30M28 -16C35 -15 39 -11 40 -6M24 -12C28 -8 29 -4 28 0" fill="none" stroke="#46545C" stroke-width="1.6" stroke-linecap="round" />
	<circle cx="19" cy="-22" r="1.8" fill="#10261A" />
{:else if kind === 'eel'}
	<path d="M-34 -8C-26 -32 -14 -32 -6 -18C2 -4 12 -5 18 -18C21 -24 26 -26 32 -25" fill="none" stroke="#6B5530" stroke-width="10" stroke-linecap="round" />
	<path d="M-32 -7C-24 -28 -14 -28 -7 -15C2 0 13 -2 20 -16C23 -21 27 -23 33 -22" fill="none" stroke="#C7A964" stroke-width="3" stroke-linecap="round" />
	<circle cx="32" cy="-27" r="1.6" fill="#FFFFFF" />
{:else if kind === 'crab'}
	<path d="M-14 -10L-27 -10L-31 -2M-12 -6L-22 -3L-24 2M14 -10L27 -10L31 -2M12 -6L22 -3L24 2M-14 -18L-25 -25M14 -18L25 -25M-6 -26V-33M6 -26V-33" fill="none" stroke="#B94A27" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
	<path d="M-26 -24C-36 -28 -35 -42 -25 -43L-27 -35L-19 -39C-17 -31 -20 -25 -26 -24ZM26 -24C36 -28 35 -42 25 -43L27 -35L19 -39C17 -31 20 -25 26 -24Z" fill="#DE6A40" />
	<ellipse cy="-16" rx="19" ry="12" fill="#DE6A40" />
	<path d="M-7 -12C-3 -9 3 -9 7 -12" fill="none" stroke="#B94A27" stroke-width="1.8" stroke-linecap="round" />
	<circle cx="-6" cy="-34" r="2.6" fill="#10261A" />
	<circle cx="6" cy="-34" r="2.6" fill="#10261A" />
{:else if kind === 'snail'}
	<path d="M-28 0C-22 -9 4 -6 16 -10C18 -20 21 -26 26 -25C33 -23 31 -3 21 0Z" fill="#D8BB8A" />
	<path d="M25 -24L23 -33M28 -24L31 -32" stroke="#B2925E" stroke-width="2" stroke-linecap="round" />
	<circle cx="-3" cy="-21" r="17" fill="#8C5E34" />
	<path d="M-3 -21C-3 -25 3 -25 3 -20C3 -13 -10 -13 -10 -22C-10 -32 6 -34 9 -22" fill="none" stroke="#E3C08F" stroke-width="2.8" stroke-linecap="round" />
{:else if kind === 'clam'}
	<path d="M-7 0H7L10 -7H-10Z" fill="#A5876A" />
	<path d="M0 -3C-20 -5 -29 -20 -22 -31C-12 -41 12 -41 22 -31C29 -20 20 -5 0 -3Z" fill="#E3C6A4" />
	<path d="M0 -4L-17 -31M0 -4L-7 -37M0 -4L7 -37M0 -4L17 -31" stroke="#B08E6B" stroke-width="2" stroke-linecap="round" />
{:else if kind === 'frog'}
	<path d="M-22 0H-6M6 0H20" stroke="#3E8A35" stroke-width="4" stroke-linecap="round" />
	<path d="M-22 -8C-20 -24 -4 -30 10 -28C18 -20 16 -4 4 -1H-16C-21 -2 -23 -5 -22 -8Z" fill="#62B14B" />
	<ellipse cx="-11" cy="-8" rx="11" ry="8" fill="#4A9A3C" />
	<ellipse cx="13" cy="-23" rx="14" ry="10" fill="#74C25A" />
	<circle cx="7" cy="-33" r="5" fill="#74C25A" />
	<circle cx="18" cy="-33" r="5" fill="#74C25A" />
	<circle cx="8" cy="-33" r="2.2" fill="#10261A" />
	<circle cx="19" cy="-33" r="2.2" fill="#10261A" />
	<path d="M4 -20C10 -16 19 -16 25 -21" fill="none" stroke="#2F6E2A" stroke-width="1.8" stroke-linecap="round" />
{:else}
	<path d="M-18 -20L-34 -32C-30 -24 -30 -16 -34 -8Z" fill={colors[1]} />
	<path d="M-10 -30C-4 -42 10 -40 14 -31Z" fill={colors[1]} />
	<path d="M-22 -20C-10 -38 16 -38 30 -20C16 -2 -10 -2 -22 -20Z" fill={colors[0]} />
	<path d="M-17 -15C-4 -10 14 -9 27 -17C14 -2 -8 -3 -17 -15Z" fill={colors[2]} />
	<path d="M15 -30C10 -24 10 -15 15 -10M-8 -25C-4 -23 -4 -19 -8 -17M1 -25C5 -23 5 -19 1 -17" fill="none" stroke={colors[1]} stroke-width="1.8" stroke-linecap="round" />
	<circle cx="21" cy="-23" r="2.6" fill="#FFFFFF" />
	<circle cx="21.6" cy="-23" r="1.5" fill="#10261A" />
{/if}
