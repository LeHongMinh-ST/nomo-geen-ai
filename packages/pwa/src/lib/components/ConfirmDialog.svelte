<script lang="ts">
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { buttonClasses } from './button-styles';
	import Icon from './Icon.svelte';

	interface Props {
		open?: boolean;
		title: string;
		description: string;
		confirmLabel?: string;
		cancelLabel?: string;
		icon?: IconName;
		onConfirm?: () => void;
		onCancel?: () => void;
		class?: string;
	}

	let {
		open = $bindable(false),
		title,
		description,
		confirmLabel = 'Xác nhận',
		cancelLabel = 'Để sau',
		icon = 'clock',
		onConfirm,
		onCancel,
		class: className = ''
	}: Props = $props();
</script>

<AlertDialogPrimitive.Root bind:open>
	<AlertDialogPrimitive.Portal>
		<AlertDialogPrimitive.Overlay class="fixed inset-0 z-50 bg-overlay animate-fade-in" />
		<AlertDialogPrimitive.Content
			class={cn(
				'fixed top-1/2 left-1/2 z-50 flex w-[326px] max-w-[calc(100vw-40px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2.5 rounded-dialog bg-white px-5 pt-6 pb-5 text-center text-ink focus:outline-none',
				className
			)}
		>
			<span
				class="flex size-14 shrink-0 items-center justify-center rounded-pill bg-white shadow-inset-ring"
			>
				<Icon name={icon} size={26} strokeWidth={1.75} class="text-green-700" />
			</span>
			<AlertDialogPrimitive.Title
				class="m-0 text-19 font-semibold text-ink"
			>
				{title}
			</AlertDialogPrimitive.Title>
			<AlertDialogPrimitive.Description class="type-body m-0 text-ink-2">
				{description}
			</AlertDialogPrimitive.Description>
			<div class="mt-1.5 grid w-full grid-cols-2 gap-2.5">
				<AlertDialogPrimitive.Cancel
					class={buttonClasses('tonal-green', 'dialog', 'w-full')}
					onclick={() => onCancel?.()}
				>
					{cancelLabel}
				</AlertDialogPrimitive.Cancel>
				<AlertDialogPrimitive.Action
					class={buttonClasses('primary', 'dialog', 'w-full')}
					onclick={() => onConfirm?.()}
				>
					{confirmLabel}
				</AlertDialogPrimitive.Action>
			</div>
		</AlertDialogPrimitive.Content>
	</AlertDialogPrimitive.Portal>
</AlertDialogPrimitive.Root>
