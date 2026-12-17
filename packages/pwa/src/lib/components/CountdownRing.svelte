<script lang="ts">
	import { onMount } from 'svelte';
	import { cn } from '#lib/utils/cn';

	interface Props {
		/** Số ngày còn lại (0 hoặc âm = đã an toàn). */
		remaining: number;
		/** Tổng thời gian cách ly/ngưng thuốc (ngày). */
		total: number;
		/** [chưa an toàn, sắp an toàn, đã an toàn] */
		statusLabels?: readonly [string, string, string];
		note?: string;
		/** Ngưng thuốc dùng màu cam thay vì vàng ở trạng thái sắp an toàn. */
		warnTone?: 'yellow' | 'orange';
		size?: 'lg' | 'sm';
		class?: string;
	}

	let {
		remaining,
		total,
		statusLabels = ['Chưa ăn', 'Sắp an toàn', 'Ăn được'],
		note,
		warnTone = 'yellow',
		size = 'lg',
		class: className = ''
	}: Props = $props();

	let mounted = $state(false);
	onMount(() => {
		const frame = requestAnimationFrame(() => {
			mounted = true;
		});
		return () => cancelAnimationFrame(frame);
	});

	const dim = $derived(size === 'sm' ? 72 : 112);
	const vb = $derived(size === 'sm' ? 100 : 112);
	const r = $derived(size === 'sm' ? 44.5 : 46);
	const stroke = 9;
	const center = $derived(vb / 2);
	const circumference = $derived(2 * Math.PI * r);

	const safe = $derived(remaining <= 0);
	const clampedRemaining = $derived(Math.max(0, remaining));
	const elapsed = $derived(
		total > 0 ? Math.min(Math.max(total - clampedRemaining, 0), total) : 0
	);
	const progress = $derived(total > 0 ? elapsed / total : 0);
	const dashOffset = $derived(circumference * (1 - (mounted ? progress : 0)));

	const config = $derived.by(() => {
		if (safe) {
			return {
				arc: 'var(--color-green-leaf)',
				ink: 'text-green-700',
				chip: 'bg-mint-100',
				status: statusLabels[2],
				big: '✓',
				small: 'đủ ngày'
			};
		}
		if (clampedRemaining > total / 2) {
			return {
				arc: 'var(--color-red-500)',
				ink: 'text-red-ink',
				chip: 'bg-red-50',
				status: statusLabels[0],
				big: String(clampedRemaining),
				small: 'ngày nữa'
			};
		}
		return {
			arc: warnTone === 'orange' ? 'var(--color-orange-500)' : 'var(--color-yellow-500)',
			ink: warnTone === 'orange' ? 'text-orange-ink-2' : 'text-yellow-ink',
			chip: warnTone === 'orange' ? 'bg-orange-50' : 'bg-yellow-50',
			status: statusLabels[1],
			big: String(clampedRemaining),
			small: 'ngày nữa'
		};
	});
</script>

<div class={cn('flex flex-col items-center gap-2 text-center', className)}>
	<div class="relative" style={`width: ${dim}px; height: ${dim}px`}>
		<svg
			width={dim}
			height={dim}
			viewBox={`0 0 ${vb} ${vb}`}
			fill="none"
			aria-hidden="true"
			focusable="false"
		>
			<circle
				cx={center}
				cy={center}
				r={r}
				fill="none"
				stroke="var(--color-line-soft)"
				stroke-width={stroke}
			/>
			<circle
				cx={center}
				cy={center}
				r={r}
				fill="none"
				stroke={config.arc}
				stroke-width={stroke}
				stroke-linecap="round"
				stroke-dasharray={circumference}
				stroke-dashoffset={dashOffset}
				style="transition: stroke-dashoffset 600ms var(--ease-screen)"
				transform={`rotate(-90 ${center} ${center})`}
			/>
		</svg>
		<div class="absolute inset-0 flex flex-col items-center justify-center">
			<span
				class={cn(
					size === 'sm' ? 'text-22 leading-[1.5rem] font-bold' : 'text-28 font-semibold',
					config.ink
				)}
			>
				{config.big}
			</span>
			<span class="text-12 text-ink-2">
				{config.small}
			</span>
		</div>
	</div>
	<span class={cn('type-caption rounded-pill px-3 py-[3px] font-medium', config.chip, config.ink)}>
		{config.status}
	</span>
	{#if note}
		<span class="type-caption text-ink-2">{note}</span>
	{/if}
</div>
