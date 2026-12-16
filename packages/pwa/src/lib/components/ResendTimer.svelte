<script lang="ts">
	import { untrack } from 'svelte';
	import { cn } from '#lib/utils/cn';
	import Button from './Button.svelte';

	interface Props {
		cooldown?: number;
		label?: string;
		disabled?: boolean;
		class?: string;
		onResend?: () => void;
	}

	let { cooldown = 60, label = 'Gửi lại mã', disabled = false, class: className = '', onResend }: Props = $props();
	let remaining = $state(untrack(() => cooldown));
	const countdown = $derived(
		`${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
	);

	$effect(() => {
		const timer = setInterval(() => {
			if (remaining > 0) remaining -= 1;
		}, 1000);
		return () => clearInterval(timer);
	});

	function resend() {
		if (remaining > 0 || disabled) return;
		onResend?.();
		remaining = cooldown;
	}
</script>

<div class={cn('flex items-center gap-2', className)}>
	<Button variant="tonal-green" size="m" disabled={disabled || remaining > 0} onclick={resend}>
		{remaining > 0 ? `${label} sau ${countdown}` : label}
	</Button>
</div>
