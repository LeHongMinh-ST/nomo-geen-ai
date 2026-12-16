<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import Icon from './Icon.svelte';

	interface Props {
		value?: string;
		placeholder?: string;
		ariaLabel?: string;
		class?: string;
		oninput?: (value: string) => void;
	}

	let {
		value = $bindable(''),
		placeholder = 'Tìm kiếm cây, bệnh, vật tư',
		ariaLabel,
		class: className = '',
		oninput
	}: Props = $props();

	function handleInput(event: Event & { currentTarget: HTMLInputElement }) {
		oninput?.(event.currentTarget.value);
	}
</script>

<div
	role="search"
	class={cn(
		'flex h-14 items-center gap-2.5 rounded-search border-[1.5px] border-card-border bg-white px-[18px] shadow-lift-1 transition-colors focus-within:border-green-action has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-600',
		className
	)}
>
	<Icon name="search" size={24} strokeWidth={1.75} class="shrink-0 text-ink-2" />
	<input
		type="search"
		bind:value
		{placeholder}
		aria-label={ariaLabel ?? placeholder}
		class="min-w-0 flex-1 bg-transparent type-body-l text-ink outline-none placeholder:text-ink-placeholder"
		oninput={handleInput}
	/>
</div>
