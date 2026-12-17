<script lang="ts">
	import { type BannerTone, InlineBanner } from '#lib/components';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { pwaComponentsCopy } from '../constants';

	interface Props {
		contextName: string;
		detail?: string;
		icon?: IconName;
		tone?: BannerTone;
		disabled?: boolean;
		dismissible?: boolean;
		class?: string;
		onChange?: () => void;
		onDismiss?: () => void;
	}

	let {
		contextName,
		detail,
		icon = 'leaf',
		tone = 'info',
		disabled = false,
		dismissible = false,
		class: className = '',
		onChange,
		onDismiss
	}: Props = $props();

	const copy = pwaComponentsCopy.context;
</script>

<div class={cn(className)}>
	<InlineBanner
		{tone}
		{icon}
		title={copy.label(contextName)}
		description={detail ?? copy.detailDefault}
		actionLabel={onChange && !disabled ? copy.change : undefined}
		onAction={() => !disabled && onChange?.()}
		dismissible={dismissible && Boolean(onDismiss) && !disabled}
		onDismiss={dismissible && onDismiss ? () => !disabled && onDismiss?.() : undefined}
	/>
</div>
