<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import Icon from '#lib/components/Icon.svelte';
	import { cn } from '#lib/utils/cn';
	import { assistantCopy } from '../constants';

	interface Props {
		open?: boolean;
		onAsk?: () => void;
		onDiagnose?: () => void;
		onRecent?: (question: string) => void;
		onHistory?: () => void;
	}

	let { open = $bindable(false), onAsk, onDiagnose, onRecent, onHistory }: Props = $props();

	const toneClasses: Record<'green' | 'blue' | 'orange' | 'red', string> = {
		green: 'bg-green-600',
		blue: 'bg-blue-600',
		orange: 'bg-orange-600',
		red: 'bg-red-500'
	};

	const visibleActions = $derived(
		assistantCopy.actions.filter(
			(action) => !('temporarilyHidden' in action && action.temporarilyHidden)
		)
	);

	function choose(actionId: string): void {
		open = false;
		if (actionId === 'ask') onAsk?.();
		if (actionId === 'diagnose') onDiagnose?.();
	}

	function chooseRecent(question: string): void {
		open = false;
		onRecent?.(question);
	}

	function openHistory(): void {
		open = false;
		onHistory?.();
	}
</script>

<DialogPrimitive.Root bind:open>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="fixed inset-0 z-50 bg-overlay-soft animate-overlay-in" />
		<DialogPrimitive.Content
			class="fixed bottom-0 left-1/2 z-50 flex max-h-[92dvh] w-full max-w-[430px] -translate-x-1/2 flex-col overflow-hidden rounded-t-[30px] bg-white text-ink shadow-capsule animate-sheet-in focus:outline-none"
		>
			<header class="relative shrink-0 overflow-hidden bg-gradient-panel px-5 pt-2.5 pb-4">
				<span class="mx-auto mb-1 block h-[5px] w-10 rounded-pill bg-handle" aria-hidden="true"></span>
				<svg
					width="68"
					height="72"
					viewBox="0 0 72 80"
					class="pointer-events-none absolute top-[22px] right-[68px]"
					aria-hidden="true"
					focusable="false"
				>
					<path
						d="M36 76C34 58 30 40 24 18"
						fill="none"
						class="stroke-green-leaf"
						stroke-width="3"
						stroke-linecap="round"
					/>
					<path
						d="M27 34C13 33 6 23 4 8 18 9 27 19 27 34Z"
						class="fill-green-300"
					/>
					<path d="M32 53C17 54 9 46 6 34 20 33 30 40 32 53Z" class="fill-green-leaf" />
					<path
						d="M46 24C53 19 60 20 65 26 58 30 51 29 46 24Z"
						class="fill-yellow-500"
					/>
				</svg>
				<div class="relative flex items-start justify-between gap-3 pt-1.5">
					<div class="min-w-0">
						<DialogPrimitive.Title
							class="m-0 text-20 leading-7 font-semibold text-ink">{assistantCopy.title}</DialogPrimitive.Title
						>
						<DialogPrimitive.Description class="m-0 mt-0.5 text-15 leading-[21px] text-ink-2">
							{assistantCopy.subtitle}
						</DialogPrimitive.Description>
					</div>
					<button
						type="button"
						aria-label={assistantCopy.closeLabel}
						class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-ink shadow-lift-sm transition-transform active:scale-95"
						onclick={() => (open = false)}
					>
						<Icon name="x" size={22} strokeWidth={1.85} />
					</button>
				</div>
			</header>

			<div
				class="flex flex-col gap-5 overflow-y-auto px-5 pt-1 pb-[calc(20px+env(safe-area-inset-bottom,0px))]"
			>
				<div class="grid grid-cols-2 gap-3">
					{#each visibleActions as action (action.id)}
						<button
							type="button"
							class={cn(
								'flex min-h-[132px] flex-col items-start justify-between rounded-[20px] p-3.5 text-left text-white shadow-lift-1 transition-transform active:scale-[0.99] active:brightness-95',
								toneClasses[action.tone]
							)}
							onclick={() => choose(action.id)}
						>
							<span
								class="relative flex size-11 items-center justify-center rounded-pill bg-white"
							>
								<Icon
									name={action.icon}
									size={24}
									strokeWidth={1.85}
									class="text-orange-500"
								/>
								<Icon
									name="leaf"
									size={13}
									strokeWidth={1.9}
									fill="var(--color-green-500)"
									class="absolute right-[8px] bottom-[7px] text-green-700"
								/>
							</span>
							<span class="whitespace-pre-line text-17 leading-[22px] font-semibold text-white">
								{action.label}
							</span>
						</button>
					{/each}
				</div>

				<section class="flex flex-col gap-2.5">
					<div class="flex items-center justify-between gap-3">
						<h3 class="m-0 text-18 leading-6 font-semibold text-ink">{assistantCopy.recentTitle}</h3>
						<button
							type="button"
							aria-label={assistantCopy.historyActionLabel}
							class="inline-flex min-h-11 items-center gap-0.5 bg-transparent text-14 text-ink-2"
							onclick={openHistory}
						>
							{assistantCopy.historyLabel}
							<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
						</button>
					</div>
					<ul
						class="m-0 overflow-hidden rounded-[22px] border border-line-soft bg-white p-0 list-none"
					>
						{#each assistantCopy.recent as item, index (item.id)}
							<li
								class={cn(
									index < assistantCopy.recent.length - 1 && 'border-b border-line-soft'
								)}
							>
								<button
									type="button"
									class="flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left text-ink transition-colors active:bg-surface-tint"
									onclick={() => chooseRecent(item.question)}
								>
									<span
										class="flex size-9 shrink-0 items-center justify-center rounded-pill border border-line-soft bg-white text-green-700"
									>
										<Icon name="chat" size={18} strokeWidth={1.85} />
									</span>
									<span class="min-w-0 flex-1 truncate text-15 font-medium">{item.question}</span>
									<span class="shrink-0 text-13 text-ink-2">{item.timeLabel}</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			</div>
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
