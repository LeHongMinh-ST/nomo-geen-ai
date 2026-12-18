<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		value?: string;
		placeholder?: string;
		onSend?: (text: string) => void;
		onCamera?: () => void;
		cameraDisabled?: boolean;
		onVoice?: () => void;
		class?: string;
	}

	let {
		value = $bindable(''),
		placeholder = 'Hỏi NomoGreen…',
		onSend,
		onCamera,
		cameraDisabled = false,
		onVoice,
		class: className = ''
	}: Props = $props();

	function submit(event: SubmitEvent) {
		event.preventDefault();
		onSend?.(value);
	}
</script>

<form
	class={cn(
		'flex items-center gap-1.5 rounded-pill border-[1.5px] border-card-border bg-white p-[5px] transition-colors focus-within:border-green-action',
		className
	)}
	onsubmit={submit}
>
	<button
		type="button"
		aria-label="Chụp ảnh"
		disabled={cameraDisabled}
		class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-green-700 shadow-inset-ring disabled:opacity-40"
		onclick={onCamera}
	>
		<Icon name="camera" size={22} strokeWidth={1.75} />
	</button>
	<input
		bind:value
		{placeholder}
		aria-label={placeholder}
		class="min-w-0 flex-1 bg-transparent px-1 type-body-l text-ink outline-none placeholder:text-ink-placeholder"
	/>
	<button
		type="button"
		aria-label="Nói bằng giọng nói"
		class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-transparent text-green-700"
		onclick={onVoice}
	>
		<Icon name="mic" size={22} strokeWidth={1.75} />
	</button>
	<button
		type="submit"
		aria-label="Gửi"
		class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-green-600 text-white active:bg-green-pressed"
	>
		<Icon name="send" size={20} strokeWidth={1.75} />
	</button>
</form>
