<script lang="ts">
	import type { IconName } from '#lib/icons/paths';
	import { cn } from '#lib/utils/cn';
	import Button from './Button.svelte';
	import type { ButtonVariant } from './button-styles';
	import Icon from './Icon.svelte';
	import type { VerdictCriterion, VerdictTone } from './types';

	interface Props {
		tone?: VerdictTone;
		label: string;
		context: string;
		verdict: string;
		criteria: VerdictCriterion[];
		ctaLabel: string;
		onCta?: () => void;
		class?: string;
	}

	let {
		tone = 'safe',
		label,
		context,
		verdict,
		criteria,
		ctaLabel,
		onCta,
		class: className = ''
	}: Props = $props();

	const toneConfig: Record<
		VerdictTone,
		{
			icon: IconName;
			tint: string;
			border: string;
			solid: string;
			ink: string;
			ctaVariant: ButtonVariant;
			ctaShadow: boolean;
		}
	> = {
		safe: {
			icon: 'check',
			tint: 'bg-verdict-safe-tint',
			border: 'border-mint-200',
			solid: 'bg-green-action',
			ink: 'text-green-700',
			ctaVariant: 'primary',
			ctaShadow: true
		},
		warn: {
			icon: 'alert-dot',
			tint: 'bg-verdict-warn-tint',
			border: 'border-orange-border',
			solid: 'bg-orange-600',
			ink: 'text-yellow-ink',
			ctaVariant: 'tonal-blue',
			ctaShadow: false
		},
		danger: {
			icon: 'x',
			tint: 'bg-red-wash',
			border: 'border-red-border',
			solid: 'bg-red-500',
			ink: 'text-red-ink',
			ctaVariant: 'tonal-green',
			ctaShadow: false
		}
	};

	const criteriaStyle: Record<
		VerdictCriterion['state'],
		{ bg: string; fg: string; icon: IconName }
	> = {
		pass: { bg: 'bg-mint-100', fg: 'text-green-700', icon: 'check' },
		warn: { bg: 'bg-yellow-50', fg: 'text-yellow-ink', icon: 'alert-dot' },
		fail: { bg: 'bg-red-50', fg: 'text-red-ink', icon: 'x' }
	};

	const config = $derived(toneConfig[tone]);
</script>

<article
	class={cn(
		'overflow-hidden rounded-card border-[1.5px] bg-white text-ink',
		config.border,
		className
	)}
>
	<div class={cn('flex items-center gap-3 p-4', config.tint)}>
		<span
			class={cn(
				'flex size-12 shrink-0 items-center justify-center rounded-pill text-white',
				config.solid
			)}
		>
			<Icon name={config.icon} size={24} strokeWidth={2.5} />
		</span>
		<div class="flex min-w-0 flex-col">
			<span class={cn('text-19 font-semibold', config.ink)}>{label}</span>
			<span class="type-caption text-ink-4">{context}</span>
		</div>
	</div>

	<div class="flex flex-col gap-3.5 p-4">
		<p class="m-0 text-17 font-semibold text-ink">{verdict}</p>
		<div class="flex flex-col gap-2.5">
			{#each criteria as item (item.text)}
				{@const style = criteriaStyle[item.state]}
				<div class="flex items-start gap-2.5">
					<span
						class={cn(
							'mt-px flex size-[22px] shrink-0 items-center justify-center rounded-pill',
							style.bg,
							style.fg
						)}
					>
						<Icon name={style.icon} size={13} strokeWidth={3} />
					</span>
					<span class="type-body text-ink">{item.text}</span>
				</div>
			{/each}
		</div>
		<Button
			variant={config.ctaVariant}
			size="dialog"
			full
			class={cn('font-medium', config.ctaShadow && 'shadow-cta')}
			onclick={onCta}
		>
			{ctaLabel}
		</Button>
	</div>
</article>
