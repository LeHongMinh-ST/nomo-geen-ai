<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	interface Props {
		text?: string;
		status?: 'pending' | 'ready' | 'error';
		durationLabel?: string;
		onReplay?: () => void;
		replayLabel?: string;
		class?: string;
	}

	let {
		text,
		status = 'ready',
		durationLabel,
		onReplay,
		replayLabel = 'Nghe lại',
		class: className = ''
	}: Props = $props();

	const statusText = $derived(
		status === 'pending'
			? 'Chờ nhận diện giọng nói khi có mạng'
			: status === 'error'
				? 'Không nghe rõ — thử nói lại giúp mình nhé'
				: ''
	);
</script>

<div class={`flex flex-col items-end gap-1 ${className}`}>
	<div class="max-w-[280px] rounded-[20px_20px_6px_20px] bg-blue-600 px-4 py-2.5 text-15 leading-[22px] text-white">
		{#if text}
			{text}
		{:else if status === 'pending'}
			<Icon name="giong-noi" size={18} strokeWidth={1.75} class="text-white" label="Đang chờ nhận diện giọng nói" />
		{:else}
			<span class="text-white/85">Chưa có bản chữ</span>
		{/if}
	</div>
	<div class="flex items-center gap-2 type-caption text-ink-2">
		{#if durationLabel}<span>{durationLabel}</span>{/if}
		{#if statusText}<span>{statusText}</span>{/if}
		{#if onReplay}
			<button
				type="button"
				class="inline-flex min-h-8 items-center gap-1 text-blue-600"
				onclick={onReplay}
			>
				<Icon name="giong-noi" size={14} strokeWidth={1.75} />
				{replayLabel}
			</button>
		{/if}
	</div>
</div>
