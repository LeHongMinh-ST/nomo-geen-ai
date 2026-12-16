<script lang="ts">
	import { untrack } from 'svelte';
	import { cn } from '#lib/utils/cn';

	interface Props {
		value?: string;
		length?: number;
		disabled?: boolean;
		error?: string;
		ariaLabel?: string;
		class?: string;
		oninput?: (value: string) => void;
		oncomplete?: (value: string) => void;
	}

	let {
		value = $bindable(''),
		length = 6,
		disabled = false,
		error,
		ariaLabel = 'Mã xác thực OTP',
		class: className = '',
		oninput,
		oncomplete
	}: Props = $props();

	const initialLength = untrack(() => length);
	let digits = $state<string[]>(Array.from({ length: initialLength }, (_, index) => value[index] ?? ''));

	function sync() {
		const next = digits.join('');
		value = next;
		oninput?.(next);
		if (next.length === length) oncomplete?.(next);
	}

	function handleInput(index: number, event: Event & { currentTarget: HTMLInputElement }) {
		const digit = event.currentTarget.value.replace(/\D/g, '').slice(-1);
		digits[index] = digit;
		event.currentTarget.value = digit;
		sync();
		if (digit && index < length - 1) {
			const next = event.currentTarget.nextElementSibling as HTMLInputElement | null;
			next?.focus();
		}
	}

	function handleKeydown(index: number, event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
		if (event.key === 'Backspace' && !event.currentTarget.value && index > 0) {
			const previous = event.currentTarget.previousElementSibling as HTMLInputElement | null;
			previous?.focus();
		}
		if (event.key === 'ArrowLeft' && index > 0) {
			(event.currentTarget.previousElementSibling as HTMLInputElement | null)?.focus();
		}
		if (event.key === 'ArrowRight' && index < length - 1) {
			(event.currentTarget.nextElementSibling as HTMLInputElement | null)?.focus();
		}
	}

	function handlePaste(event: ClipboardEvent) {
		const pasted = event.clipboardData?.getData('text').replace(/\D/g, '').slice(0, length);
		if (!pasted) return;
		event.preventDefault();
		digits = Array.from({ length }, (_, index) => pasted[index] ?? '');
		sync();
	}
</script>

<div class={cn('flex flex-col gap-1.5', className)}>
	<fieldset
		aria-label={ariaLabel}
		class="m-0 flex items-center justify-between gap-2 border-0 p-0"
		onpaste={handlePaste}
	>
		{#each digits as _, index (index)}
			<input
				type="text"
				inputmode="numeric"
				autocomplete="one-time-code"
				maxlength="1"
				pattern="[0-9]*"
				aria-label={`${ariaLabel} ký tự ${index + 1}`}
				aria-invalid={error ? 'true' : undefined}
				value={digits[index]}
				{disabled}
				class={cn(
					'size-12 min-w-0 flex-1 rounded-input border-[1.5px] bg-white text-center text-22 font-semibold text-ink outline-none transition-colors placeholder:text-ink-placeholder focus-visible:border-green-action disabled:cursor-not-allowed disabled:opacity-60',
					error ? 'border-red-500' : digits[index] ? 'border-green-action' : 'border-card-border'
				)}
				oninput={(event) => handleInput(index, event)}
				onkeydown={(event) => handleKeydown(index, event)}
			/>
		{/each}
	</fieldset>
	{#if error}
		<p class="m-0 type-caption text-red-ink" role="alert">{error}</p>
	{/if}
</div>
