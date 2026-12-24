<script lang="ts">
	interface Props {
		message: string;
		tone?: 'danger' | 'success';
		onDismiss?: () => void;
	}

	let { message, tone = 'danger', onDismiss }: Props = $props();

	$effect(() => {
		if (!message || !onDismiss) return;
		const timer = setTimeout(() => onDismiss(), 5000);
		return () => clearTimeout(timer);
	});
</script>

<div
	class="admin-toast admin-toast-{tone}"
	role={tone === 'danger' ? 'alert' : 'status'}
	aria-live={tone === 'danger' ? 'assertive' : 'polite'}
>
	<span class="admin-toast-message">{message}</span>
	{#if onDismiss}
		<button type="button" class="admin-toast-close" aria-label="Đóng thông báo" onclick={onDismiss}>
			×
		</button>
	{/if}
</div>
