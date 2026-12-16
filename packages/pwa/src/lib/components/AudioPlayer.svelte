<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		src?: string;
		label?: string;
		duration?: number;
		compact?: boolean;
		disabled?: boolean;
		class?: string;
		onplay?: () => void;
		onended?: () => void;
	}

	let {
		src,
		label = 'Bản ghi âm',
		duration,
		compact = false,
		disabled = false,
		class: className = '',
		onplay,
		onended
	}: Props = $props();

	let playing = $state(false);
	let progress = $state(0);
	let audioElement: HTMLAudioElement | undefined = $state();

	const elapsedLabel = $derived.by(() => {
		if (duration && audioElement?.duration) {
			return formatTime(progress * audioElement.duration);
		}
		if (duration) return formatTime(playing ? 0 : 0);
		return '';
	});
	const durationLabel = $derived.by(() => {
		if (audioElement?.duration) return formatTime(audioElement.duration);
		if (duration) return formatTime(duration);
		return '';
	});

	function formatTime(seconds: number): string {
		const total = Math.max(0, Math.round(seconds));
		return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
	}

	function toggle() {
		if (disabled) return;
		if (!src || !audioElement) {
			playing = !playing;
			if (playing) onplay?.();
			else onended?.();
			return;
		}
		if (playing) {
			audioElement.pause();
			playing = false;
			return;
		}
		void audioElement
			.play()
			.then(() => {
				playing = true;
				onplay?.();
			})
			.catch(() => {
				playing = false;
			});
	}

	function handleTimeUpdate(event: Event & { currentTarget: HTMLAudioElement }) {
		const audio = event.currentTarget;
		if (audio.duration) progress = audio.currentTime / audio.duration;
	}

	function handleEnded() {
		playing = false;
		progress = 0;
		onended?.();
	}
</script>

<div
	class={cn(
		'flex items-center gap-2.5 rounded-pill border border-line-soft bg-white',
		compact ? 'px-2 py-1.5' : 'px-3 py-2',
		className
	)}
>
	<button
		type="button"
		disabled={disabled}
		aria-label={playing ? `Tạm dừng ${label}` : `Phát ${label}`}
		class="flex size-11 shrink-0 items-center justify-center rounded-pill border border-mint-200 bg-mint-50 text-green-700 disabled:cursor-not-allowed disabled:opacity-50"
		onclick={toggle}
	>
		<Icon name="giong-noi" size={20} strokeWidth={1.75} />
	</button>
	<div class="flex min-w-0 flex-1 flex-col gap-1">
		<span class="truncate text-14 font-medium text-ink">{label}</span>
		{#if duration || src}
			<div class="flex items-center gap-2">
				<span class="block h-1.5 flex-1 overflow-hidden rounded-pill bg-surface-fill">
					<span
						class="block h-full rounded-pill bg-green-action transition-[width] duration-150"
						style={`width: ${Math.round(progress * 100)}%`}
					></span>
				</span>
				<span class="shrink-0 type-caption tabular-nums text-ink-2">
					{elapsedLabel || '0:00'}{#if durationLabel} / {durationLabel}{/if}
				</span>
			</div>
		{/if}
	</div>
	{#if src}
		<!-- biome-ignore lint/a11y/useMediaCaption: Bản ghi ngắn/TTS; bản chữ hiển thị riêng ở VoiceNote -->
		<audio
			bind:this={audioElement}
			{src}
			preload="metadata"
			ontimeupdate={handleTimeUpdate}
			onended={handleEnded}
		></audio>
	{/if}
</div>
