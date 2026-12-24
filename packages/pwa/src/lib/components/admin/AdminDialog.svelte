<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';

	interface Props {
		open?: boolean;
		title: string;
		description?: string;
		onClose: () => void;
		children: Snippet;
		actions?: Snippet;
	}

	let {
		open = $bindable(false),
		title,
		description,
		onClose,
		children,
		actions
	}: Props = $props();

	let dialogEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		if (!open) return;
		void tick().then(() => dialogEl?.focus());
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				onClose();
				return;
			}
			if (event.key !== 'Tab' || !dialogEl) return;
			const focusable = dialogEl.querySelectorAll<HTMLElement>(
				'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]'
			);
			if (focusable.length === 0) return;
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (!first || !last) return;
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};
		window.addEventListener('keydown', onKeydown);
		return () => window.removeEventListener('keydown', onKeydown);
	});
</script>

{#if open}
	<!-- biome-ignore lint/a11y/noStaticElementInteractions: backdrop click closes the modal -->
	<div
		class="admin-dialog-overlay"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget) onClose();
		}}
	>
		<div
			bind:this={dialogEl}
			class="admin-dialog"
			role="dialog"
			aria-modal="true"
			aria-label={title}
			tabindex="-1"
		>
			<h2 class="admin-dialog-title">{title}</h2>
			{#if description}
				<p class="admin-dialog-desc">{description}</p>
			{/if}
			{@render children()}
			{#if actions}
				<div class="admin-dialog-actions">{@render actions()}</div>
			{/if}
		</div>
	</div>
{/if}
