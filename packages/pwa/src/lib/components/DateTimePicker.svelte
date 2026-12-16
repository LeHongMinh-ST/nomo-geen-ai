<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		label?: string;
		value?: string;
		mode?: 'date' | 'datetime';
		placeholder?: string;
		hint?: string;
		error?: string;
		disabled?: boolean;
		min?: string;
		max?: string;
		id?: string;
		class?: string;
		onchange?: (value: string) => void;
	}

	const uid = $props.id();
	let {
		label,
		value = $bindable(''),
		mode = 'date',
		placeholder,
		hint,
		error,
		disabled = false,
		min,
		max,
		id = uid,
		class: className = '',
		onchange
	}: Props = $props();

	const initial = new Date();
	let open = $state(false);
	let rootElement: HTMLDivElement | undefined = $state();
	let viewYear = $state(initial.getFullYear());
	let viewMonth = $state(initial.getMonth());
	let draftDate = $state(value.slice(0, 10));
	let draftHour = $state(7);
	let draftMinute = $state(0);

	const displayValue = $derived.by(() => {
		if (!value) return placeholder ?? (mode === 'datetime' ? 'Chọn ngày giờ' : 'Chọn ngày');
		const [datePart, timePart] = value.split('T');
		const [year, month, day] = datePart.split('-').map(Number);
		if (!year || !month || !day) return value;
		const dateText = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
		return mode === 'datetime' && timePart ? `${timePart.slice(0, 5)} ${dateText}` : dateText;
	});

	const monthLabel = $derived(`Tháng ${viewMonth + 1}/${viewYear}`);
	const daysInMonth = $derived(new Date(viewYear, viewMonth + 1, 0).getDate());
	const leadingEmpty = $derived((new Date(viewYear, viewMonth, 1).getDay() + 6) % 7);
	const calendarCells = $derived([
		...Array.from({ length: leadingEmpty }, () => null),
		...Array.from({ length: daysInMonth }, (_, index) => index + 1)
	]);

	function toDateString(year: number, month: number, day: number): string {
		return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
	}

	function syncDraftFromValue() {
		const source = value ? new Date(value) : new Date();
		const valid = !Number.isNaN(source.getTime()) ? source : new Date();
		draftDate = value ? value.slice(0, 10) : toDateString(valid.getFullYear(), valid.getMonth(), valid.getDate());
		viewYear = Number(draftDate.slice(0, 4)) || valid.getFullYear();
		viewMonth = (Number(draftDate.slice(5, 7)) || valid.getMonth() + 1) - 1;
		if (mode === 'datetime' && value.includes('T')) {
			const [hours, minutes] = value.split('T')[1]?.split(':').map(Number) ?? [];
			draftHour = Number.isFinite(hours) ? hours : 7;
			draftMinute = Number.isFinite(minutes) ? Math.floor(minutes / 5) * 5 : 0;
		}
	}

	const todayString = $derived.by(() => {
		const now = new Date();
		return toDateString(now.getFullYear(), now.getMonth(), now.getDate());
	});
	const tomorrowString = $derived.by(() => {
		const next = new Date();
		next.setDate(next.getDate() + 1);
		return toDateString(next.getFullYear(), next.getMonth(), next.getDate());
	});

	$effect(() => {
		if (!open) return;
		const closeOnOutside = (event: PointerEvent) => {
			if (rootElement && !rootElement.contains(event.target as Node)) open = false;
		};
		window.addEventListener('pointerdown', closeOnOutside);
		return () => window.removeEventListener('pointerdown', closeOnOutside);
	});

	function changeMonth(offset: number) {
		const next = new Date(viewYear, viewMonth + offset, 1);
		viewYear = next.getFullYear();
		viewMonth = next.getMonth();
	}

	function chooseDate(dateString: string) {
		draftDate = dateString;
		const [year, month] = dateString.split('-').map(Number);
		viewYear = year;
		viewMonth = month - 1;
	}

	function adjustTime(hourDelta: number, minuteDelta: number) {
		if (hourDelta) {
			draftHour = (draftHour + hourDelta + 24) % 24;
		}
		if (minuteDelta) {
			const total = draftHour * 60 + draftMinute + minuteDelta;
			const normalized = ((total % 1440) + 1440) % 1440;
			draftHour = Math.floor(normalized / 60);
			draftMinute = normalized % 60;
		}
	}

	function isDisabledDate(dateString: string): boolean {
		if (min && dateString < min.slice(0, 10)) return true;
		if (max && dateString > max.slice(0, 10)) return true;
		return false;
	}

	function confirm() {
		if (!draftDate || isDisabledDate(draftDate)) return;
		const next =
			mode === 'datetime'
				? `${draftDate}T${String(draftHour).padStart(2, '0')}:${String(draftMinute).padStart(2, '0')}`
				: draftDate;
		value = next;
		open = false;
		onchange?.(next);
	}

	function cancel() {
		open = false;
	}

	function handleGlobalKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') open = false;
	}
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<div class={cn('flex flex-col gap-1.5', className)}>
	{#if label}
		<label for={id} class="text-15 font-medium text-ink">{label}</label>
	{/if}
	<div class="relative" bind:this={rootElement}>
		<button
			{id}
			type="button"
			disabled={disabled}
			aria-haspopup="dialog"
			aria-expanded={open}
			class={cn(
				'flex min-h-[52px] w-full items-center gap-2 rounded-input border-[1.5px] bg-white px-4 text-left text-16 transition-colors focus-visible:border-green-action disabled:cursor-not-allowed disabled:opacity-60',
				error ? 'border-red-500' : 'border-card-border',
				value ? 'text-ink' : 'text-ink-placeholder'
			)}
			onclick={() => {
				open = !open;
				if (open) syncDraftFromValue();
			}}
		>
			<Icon name="clock" size={20} strokeWidth={1.75} class="shrink-0 text-green-700" />
			<span class="min-w-0 flex-1 truncate">{displayValue}</span>
			<Icon
				name="chevron-down"
				size={18}
				strokeWidth={1.75}
				class={cn('shrink-0 text-ink-2 transition-transform', open && 'rotate-180')}
			/>
		</button>

		{#if open}
			<div
				role="dialog"
				aria-label={label ?? 'Chọn ngày'}
				class="absolute z-30 mt-1 w-full rounded-card border-[1.5px] border-card-border bg-white p-3 shadow-capsule"
			>
				<div class="mb-2 flex items-center gap-1.5">
					<button
						type="button"
						aria-label="Ngày mai"
						class="min-h-11 rounded-pill border border-line px-3 text-14 text-ink active:bg-surface-fill"
						onclick={() => chooseDate(tomorrowString)}
					>
						Ngày mai
					</button>
					<button
						type="button"
						class="min-h-11 rounded-pill border border-line px-3 text-14 text-ink active:bg-surface-fill"
						onclick={() => chooseDate(todayString)}
					>
						Hôm nay
					</button>
				</div>
				<div class="mb-2 flex items-center justify-between gap-2">
					<button
						type="button"
						aria-label="Tháng trước"
						class="flex size-11 items-center justify-center rounded-pill border border-line text-ink active:bg-surface-fill"
						onclick={() => changeMonth(-1)}
					>
						<Icon name="chevron-right" size={18} strokeWidth={2} class="rotate-180" />
					</button>
					<span class="text-15 font-semibold text-ink">{monthLabel}</span>
					<button
						type="button"
						aria-label="Tháng sau"
						class="flex size-11 items-center justify-center rounded-pill border border-line text-ink active:bg-surface-fill"
						onclick={() => changeMonth(1)}
					>
						<Icon name="chevron-right" size={18} strokeWidth={2} />
					</button>
				</div>
				<div class="grid grid-cols-7 gap-1 text-center type-caption text-ink-2">
					{#each ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as weekday (weekday)}
						<span aria-hidden="true">{weekday}</span>
					{/each}
				</div>
				<div class="mt-1 grid grid-cols-7 gap-1">
					{#each calendarCells as day, index (`cell-${index}`)}
						{#if day === null}
							<span aria-hidden="true"></span>
						{:else}
							{@const dateString = toDateString(viewYear, viewMonth, day)}
							{@const selectedDate = draftDate === dateString}
							{@const disabledDate = isDisabledDate(dateString)}
							<button
								type="button"
								disabled={disabledDate}
								aria-label={`Ngày ${day} tháng ${viewMonth + 1} năm ${viewYear}`}
								aria-pressed={selectedDate}
								class={cn(
									'flex size-11 items-center justify-center rounded-pill text-14 transition-colors',
									selectedDate
										? 'bg-green-600 font-semibold text-white'
										: disabledDate
											? 'text-ink-disabled'
											: 'text-ink active:bg-mint-50'
								)}
								onclick={() => chooseDate(dateString)}
							>
								{day}
							</button>
						{/if}
					{/each}
				</div>

				{#if mode === 'datetime'}
					<div class="mt-3 flex items-center justify-between gap-2 border-t border-line-soft pt-3">
						<span class="text-14 text-ink-2">Giờ</span>
						<div class="flex items-center gap-1.5">
							<button
								type="button"
								aria-label="Giờ trước"
								class="flex size-11 items-center justify-center rounded-pill border border-line text-ink active:bg-surface-fill"
								onclick={() => adjustTime(-1, 0)}
							>
								−
							</button>
							<span class="min-w-10 text-center text-17 font-semibold tabular-nums text-ink">
								{String(draftHour).padStart(2, '0')}
							</span>
							<button
								type="button"
								aria-label="Giờ sau"
								class="flex size-11 items-center justify-center rounded-pill border border-line text-ink active:bg-surface-fill"
								onclick={() => adjustTime(1, 0)}
							>
								+
							</button>
							<span class="text-17 font-semibold text-ink">:</span>
							<button
								type="button"
								aria-label="Phút trước"
								class="flex size-11 items-center justify-center rounded-pill border border-line text-ink active:bg-surface-fill"
								onclick={() => adjustTime(0, -5)}
							>
								−
							</button>
							<span class="min-w-10 text-center text-17 font-semibold tabular-nums text-ink">
								{String(draftMinute).padStart(2, '0')}
							</span>
							<button
								type="button"
								aria-label="Phút sau"
								class="flex size-11 items-center justify-center rounded-pill border border-line text-ink active:bg-surface-fill"
								onclick={() => adjustTime(0, 5)}
							>
								+
							</button>
						</div>
					</div>
				{/if}

				<div class="mt-3 flex gap-2">
					<Button variant="tonal-green" size="m" full onclick={cancel}>Hủy</Button>
					<Button variant="primary" size="m" full onclick={confirm}>Xong</Button>
				</div>
			</div>
		{/if}
	</div>
	{#if error}
		<p class="m-0 flex items-center gap-1 type-caption text-red-ink" role="alert">
			<Icon name="alert-dot" size={14} strokeWidth={2.25} class="shrink-0" />
			{error}
		</p>
	{:else if hint}
		<p class="m-0 type-caption text-ink-2">{hint}</p>
	{/if}
</div>
