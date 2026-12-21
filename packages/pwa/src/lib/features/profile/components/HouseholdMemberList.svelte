<script lang="ts">
	import {
		Avatar,
		Badge,
		Button,
		ConfirmDialog,
		EmptyState,
		ErrorState,
		Icon,
		SkeletonRow
	} from '#lib/components';
	import { sensitiveGroupLabel } from '#lib/kernel/household-profile';
	import { cn } from '#lib/utils/cn';
	import { profileComponentsCopy } from '../constants';
	import type { HouseholdMember } from '../types';

	interface Props {
		members?: HouseholdMember[];
		sensitiveLabels?: Record<string, string>;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		showAdd?: boolean;
		class?: string;
		onAdd?: () => void;
		onEdit?: (member: HouseholdMember) => void;
		onRemove?: (member: HouseholdMember) => void;
		onRetry?: () => void;
	}

	let {
		members = [],
		sensitiveLabels = {},
		loading = false,
		error,
		disabled = false,
		showAdd = true,
		class: className = '',
		onAdd,
		onEdit,
		onRemove,
		onRetry
	}: Props = $props();

	const copy = profileComponentsCopy.members;
	let pendingRemove = $state<HouseholdMember | null>(null);
	let confirmOpen = $state(false);

	function requestRemove(member: HouseholdMember) {
		if (disabled) return;
		pendingRemove = member;
		confirmOpen = true;
	}

	function confirmRemove() {
		const member = pendingRemove;
		pendingRemove = null;
		if (member) onRemove?.(member);
	}

	function sensitiveText(member: HouseholdMember): string {
		return member.sensitiveGroups
			.map((group) => sensitiveLabels[group] ?? sensitiveGroupLabel(group))
			.filter(Boolean)
			.join(', ');
	}
</script>

<section class={cn('flex flex-col gap-3', className)} aria-label={copy.title}>
	<div class="flex items-start justify-between gap-3">
		<div class="flex flex-col gap-0.5">
			<h2 class="type-section m-0 text-ink">{copy.title}</h2>
			<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
		</div>
		{#if showAdd && onAdd}
			<Button variant="tonal-green" size="m" {disabled} onclick={onAdd}>
				<Icon name="plus" size={18} strokeWidth={2} />
				{copy.addLabel}
			</Button>
		{/if}
	</div>

	{#if error}
		<ErrorState
			title={copy.errorTitle}
			description={error}
			actionLabel={onRetry ? copy.retry : undefined}
			onAction={onRetry}
		/>
	{:else if loading}
		<div class="flex flex-col gap-2" role="status" aria-label={copy.loading}>
			<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
			<SkeletonRow />
			<SkeletonRow />
		</div>
	{:else if members.length === 0}
		<EmptyState
			title={copy.emptyTitle}
			description={copy.emptyDescription}
			actionLabel={showAdd && onAdd ? copy.addLabel : undefined}
			onAction={onAdd}
		/>
	{:else}
		<ul class="m-0 flex list-none flex-col gap-2 p-0">
			{#each members as member (member.id)}
				{@const sensitive = sensitiveText(member)}
				<li
					class="flex items-start gap-3 rounded-[22px] bg-white p-3"
					style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
				>
					<Avatar name={member.name} src={member.avatarSrc} size="md" />
					<div class="flex min-w-0 flex-1 flex-col gap-1">
						<div class="flex flex-wrap items-center gap-1.5">
							<span class="text-16 font-semibold text-ink">{member.name}</span>
							<Badge tone={member.role === 'owner' ? 'info' : 'neutral'} compact showIcon={false}>
								{member.role === 'owner' ? copy.ownerBadge : copy.memberBadge}
							</Badge>
						</div>
						<p class="m-0 type-caption text-ink-2">
							{member.relation}{#if member.birthYear} · {member.birthYear}{/if}
						</p>
						{#if sensitive}
							<p class="m-0 flex items-center gap-1 type-caption text-orange-ink-2">
								<Icon name="alert-dot" size={14} strokeWidth={2} class="shrink-0" />
								{copy.sensitiveLabel(sensitive)}
							</p>
						{/if}
					</div>
					<div class="flex shrink-0 flex-col gap-1">
						{#if onEdit}
							<button
								type="button"
								aria-label={copy.editLabel(member.name)}
								disabled={disabled}
								class="flex size-11 items-center justify-center rounded-pill bg-white text-green-700 disabled:opacity-50"
								style="box-shadow: inset 0 0 0 1.5px #D6EEDC"
								onclick={() => !disabled && onEdit?.(member)}
							>
								<Icon name="gop-y" size={19} strokeWidth={1.75} />
							</button>
						{/if}
						{#if onRemove && member.role !== 'owner'}
							<button
								type="button"
								aria-label={copy.removeLabel(member.name)}
								disabled={disabled}
								class="flex size-11 items-center justify-center rounded-pill border border-red-border bg-white text-red-ink disabled:opacity-50"
								onclick={() => requestRemove(member)}
							>
								<Icon name="trash" size={19} strokeWidth={1.75} />
							</button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	<ConfirmDialog
		bind:open={confirmOpen}
		title={copy.removeConfirmTitle}
		description={pendingRemove ? copy.removeConfirmDescription(pendingRemove.name) : ''}
		confirmLabel={copy.removeConfirmLabel}
		cancelLabel={copy.cancelLabel}
		icon="trash"
		onConfirm={confirmRemove}
	/>
</section>
