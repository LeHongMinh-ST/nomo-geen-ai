<script lang="ts">
	import AudioPlayer from './AudioPlayer.svelte';

	interface Props {
		src?: string;
		label?: string;
		duration?: number;
		transcript?: string;
		status?: 'ready' | 'pending' | 'error';
		statusLabel?: string;
		class?: string;
	}

	let {
		src,
		label = 'Bản ghi âm',
		duration,
		transcript,
		status = 'ready',
		statusLabel,
		class: className = ''
	}: Props = $props();

	const resolvedStatusLabel = $derived(
		statusLabel ??
			(status === 'pending'
				? 'Chờ nhận diện giọng nói khi có mạng'
				: status === 'error'
					? 'Chưa xử lý được bản ghi'
					: 'Đã nhận diện giọng nói')
	);
</script>

<div class={className}>
	<AudioPlayer {src} {label} {duration} compact />
	{#if transcript}
		<p class="m-0 mt-2 rounded-block bg-surface-tint px-3 py-2 text-15 text-ink">{transcript}</p>
	{/if}
	{#if status !== 'ready' || transcript}
		<p class="m-0 mt-1 type-caption text-ink-2">{resolvedStatusLabel}</p>
	{/if}
</div>
