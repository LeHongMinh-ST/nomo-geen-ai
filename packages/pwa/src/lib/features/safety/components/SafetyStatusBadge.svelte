<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { SafetyStatus } from '../types';

	interface Props {
		status: SafetyStatus;
		label?: string;
		compact?: boolean;
		class?: string;
	}

	let { status, label, compact = false, class: className = '' }: Props = $props();

	const meta: Record<
		SafetyStatus,
		{ label: string; classes: string; icon: IconName }
	> = {
		safe: {
			label: safetyCopy.foodSafety.statuses.safe,
			classes: 'bg-mint-100 text-green-700',
			icon: 'check'
		},
		waiting: {
			label: safetyCopy.foodSafety.statuses.waiting,
			classes: 'bg-orange-50 text-orange-ink-2',
			icon: 'clock'
		},
		caution: {
			label: safetyCopy.foodSafety.statuses.caution,
			classes: 'bg-yellow-50 text-yellow-ink',
			icon: 'alert-dot'
		},
		forbidden: {
			label: safetyCopy.foodSafety.statuses.forbidden,
			classes: 'bg-red-50 text-red-ink',
			icon: 'x'
		}
	};

	const config = $derived(meta[status]);
</script>

<span
	data-status={status}
	class={cn(
		'inline-flex shrink-0 items-center gap-1.5 rounded-pill font-medium',
		compact ? 'px-2 py-0.5 text-12' : 'px-3 py-1 text-13',
		config.classes,
		className
	)}
>
	<Icon
		name={config.icon}
		size={compact ? 13 : 15}
		strokeWidth={compact ? 2 : 2.25}
		class="shrink-0"
	/>
	<span>{label ?? config.label}</span>
</span>
