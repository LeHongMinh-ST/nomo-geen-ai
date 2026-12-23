<script lang="ts">
	import { on } from 'svelte/events';

	interface Props {
		onRefresh: () => Promise<unknown>;
	}

	let { onRefresh }: Props = $props();

	const TRIGGER_PX = 56;
	const MAX_PULL_PX = 96;
	const RESISTANCE = 0.45;
	const SLOP_PX = 3;
	/** Long enough to be seen, and never stuck when the network drops midway. */
	const MIN_SPIN_MS = 500;
	const MAX_SPIN_MS = 15_000;

	let indicator: HTMLDivElement | undefined = $state();
	let pull = $state(0);
	let dragging = $state(false);
	let refreshing = $state(false);

	const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

	async function refresh(): Promise<void> {
		refreshing = true;
		pull = TRIGGER_PX;
		try {
			await Promise.race([Promise.all([onRefresh(), wait(MIN_SPIN_MS)]), wait(MAX_SPIN_MS)]);
		} catch {
			// Each screen shows its own load error.
		} finally {
			refreshing = false;
			pull = 0;
		}
	}

	// Listens on the element it is placed in: the screen's own scroller, or a page
	// that scrolls with the window.
	$effect(() => {
		const area = indicator?.parentElement;
		if (!area) return;
		let start: { x: number; y: number } | null = null;

		const atTop = () => area.scrollTop <= 0 && window.scrollY <= 0;
		const release = () => {
			start = null;
			dragging = false;
			if (!refreshing) pull = 0;
		};

		const offs = [
			on(area, 'touchstart', (event) => {
				const touch = event.touches[0];
				start =
					touch && event.touches.length === 1 && !refreshing && atTop()
						? { x: touch.clientX, y: touch.clientY }
						: null;
			}),
			on(
				area,
				'touchmove',
				(event) => {
					const touch = event.touches[0];
					if (!start || !touch) return;
					const x = Math.abs(touch.clientX - start.x);
					const y = touch.clientY - start.y;
					if (!dragging) {
						if (Math.max(x, Math.abs(y)) < SLOP_PX) return;
						// A sideways swipe or a normal scroll belongs to the screen.
						if (y <= x || !atTop()) return release();
						dragging = true;
					}
					if (event.touches.length > 1) return release();
					if (event.cancelable) event.preventDefault();
					pull = Math.min(MAX_PULL_PX, Math.max(0, y * RESISTANCE));
				},
				{ passive: false }
			),
			on(area, 'touchend', () => {
				// Offline there is nothing newer to load; the offline banner already says so.
				const triggered = dragging && pull >= TRIGGER_PX && navigator.onLine;
				release();
				if (triggered) void refresh();
			}),
			on(area, 'touchcancel', release)
		];
		return () => {
			for (const off of offs) off();
		};
	});
</script>

<div
	bind:this={indicator}
	class="ng-pull"
	class:ng-pull--moving={dragging}
	role="status"
	style:transform="translateY({pull}px)"
	style:opacity={pull > 10 ? 1 : 0}
>
	{#if refreshing}<span class="sr-only">Đang tải lại…</span>{/if}
	<span class="ng-pull-disc">
		<svg
			aria-hidden="true"
			class:animate-spin={refreshing}
			style:transform={refreshing ? undefined : `rotate(${pull * 5}deg)`}
			width="20"
			height="20"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2.2"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M20 12a8 8 0 1 1-2.6-5.9" />
			<path d="M20 3v5h-5" />
		</svg>
	</span>
</div>

<style>
	.ng-pull {
		position: absolute;
		top: -44px;
		left: 0;
		right: 0;
		z-index: 40;
		display: flex;
		justify-content: center;
		pointer-events: none;
		transition:
			transform 200ms ease-out,
			opacity 200ms ease-out;
	}
	.ng-pull--moving {
		transition: none;
	}
	.ng-pull-disc {
		display: flex;
		width: 36px;
		height: 36px;
		align-items: center;
		justify-content: center;
		border-radius: 999px;
		background: #ffffff;
		color: #1b7a34;
		box-shadow: 0 2px 8px rgba(16, 38, 26, 0.16);
	}
</style>
