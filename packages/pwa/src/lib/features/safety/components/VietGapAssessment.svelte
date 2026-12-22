<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SelectCombobox from '#lib/components/SelectCombobox.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import {
		api,
		apiErrorMessage,
		type SafetyChecklistItem,
		type SafetyCheckResponse,
	} from '#lib/kernel/api';
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';
	import type { VietGapUnit } from '../types';
	import DataCompletenessMeter from './DataCompletenessMeter.svelte';
	import DisclaimerNote from './DisclaimerNote.svelte';

	interface Props {
		units?: VietGapUnit[];
		onEvaluated?: () => void;
		class?: string;
	}

	interface AssessmentRun {
		id: string;
		checkedAt: Date;
		unitLabel: string;
		result: SafetyCheckResponse;
	}

	let { units = [],
		onEvaluated, class: className = '' }: Props = $props();

	const copy = safetyCopy.vietgap;
	const unitOptions = $derived(
		units.map((unit) => ({
			value: unit.id,
			label: unit.label,
			...(unit.siteName ? { description: unit.siteName } : {}),
		})),
	);

	let selectedUnitId = $state('');
	let loading = $state(false);
	let error = $state<string | null>(null);
	let runs = $state<AssessmentRun[]>([]);
	let selectedRunId = $state<string | null>(null);

	const selectedRun = $derived(runs.find((run) => run.id === selectedRunId) ?? runs[0] ?? null);
	const result = $derived(selectedRun?.result ?? null);
	const checklist = $derived(result?.checklist ?? []);

	const criteriaMeta = $derived.by(() => {
		if (!result) return null;
		if (result.criteriaKey) {
			return { key: result.criteriaKey, version: result.criteriaVersion };
		}
		const ref = (result.evidenceRefs ?? []).find((item) => item.type === 'STANDARDS_CRITERIA');
		if (!ref) return null;
		return {
			key: typeof ref.key === 'string' ? ref.key : undefined,
			version: typeof ref.version === 'number' ? ref.version : undefined,
		};
	});

	const allPassed = $derived(
		result !== null &&
			checklist.length > 0 &&
			result.verdict === 'A' &&
			result.dataCompleteness === 100 &&
			checklist.every((item) => item.status === 'Đạt'),
	);

	const overall = $derived.by(() => {
		if (!result) return null;
		if (checklist.length === 0) {
			const criteriaCode = result.reasonCodes.find((code) => code in copy.criteriaReasonHints);
			return {
				label: copy.overallLabels.noChecklist,
				tone: 'warn' as const,
				description: criteriaCode
					? (copy.criteriaReasonHints[criteriaCode as keyof typeof copy.criteriaReasonHints] ??
						copy.overallLabels.noChecklistDetail)
					: copy.overallLabels.noChecklistDetail,
			};
		}
		if (allPassed) {
			return {
				label: copy.overallLabels.allPassed,
				tone: 'safe' as const,
				description: copy.overallLabels.allPassedDetail,
			};
		}
		if (result.verdict === 'C' || checklist.some((item) => item.status === 'Thiếu')) {
			return {
				label: copy.overallLabels.missing,
				tone: 'danger' as const,
				description: copy.overallLabels.missingDetail,
			};
		}
		if (checklist.some((item) => item.status === 'Cần xác minh')) {
			return {
				label: copy.overallLabels.needsVerification,
				tone: 'warn' as const,
				description: copy.overallLabels.needsVerificationDetail,
			};
		}
		return {
			label: copy.overallLabels.notEnoughData,
			tone: 'info' as const,
			description: copy.overallLabels.notEnoughDataDetail,
		};
	});

	const disclaimerText = $derived(
		result?.disclaimer ? `${result.disclaimer} ${copy.disclaimer}` : copy.disclaimer,
	);

	$effect(() => {
		if (units.length === 0) {
			selectedUnitId = '';
			return;
		}
		if (!units.some((unit) => unit.id === selectedUnitId)) {
			selectedUnitId = units[0].id;
		}
	});

	function statusTone(status: string): 'safe' | 'danger' | 'warn' | 'info' | 'neutral' {
		if (status === 'Đạt') return 'safe';
		if (status === 'Thiếu') return 'danger';
		if (status === 'Cần xác minh') return 'warn';
		if (status === 'Chưa đủ dữ liệu') return 'info';
		return 'neutral';
	}

	function guidanceFor(item: SafetyChecklistItem): string | undefined {
		const hint = copy.hints[item.key as keyof typeof copy.hints];
		if (hint) return hint;
		return item.description;
	}

	function formatEvidenceRef(ref: Record<string, unknown>): string {
		const type = typeof ref.type === 'string' ? ref.type : '';
		const label =
			(copy.evidenceTypeLabels[type as keyof typeof copy.evidenceTypeLabels] ?? type) || 'Nguồn';
		const parts: string[] = [];
		if (typeof ref.id === 'string' && ref.id) {
			parts.push(ref.id);
		} else if (typeof ref.key === 'string' && ref.key) {
			parts.push(
				typeof ref.version === 'number' ? `${ref.key} v${ref.version}` : ref.key,
			);
		} else if (Array.isArray(ref.targetUseIds) && ref.targetUseIds.length > 0) {
			parts.push(ref.targetUseIds.map(String).join(', '));
		}
		if (typeof ref.safeFrom === 'string' && ref.safeFrom) {
			parts.push(`an toàn từ ${formatDateTime(ref.safeFrom)}`);
		}
		return parts.length > 0 ? `${label}: ${parts.join(' · ')}` : label;
	}

	function formatDateTime(value: string | Date): string {
		const date = typeof value === 'string' ? new Date(value) : value;
		if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : '';
		return new Intl.DateTimeFormat('vi-VN', {
			day: '2-digit',
			month: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false,
		}).format(date);
	}

	function formatTime(value: Date): string {
		return new Intl.DateTimeFormat('vi-VN', {
			hour: '2-digit',
			minute: '2-digit',
			hour12: false,
		}).format(value);
	}

	async function runEvaluation(): Promise<void> {
		const unitId = selectedUnitId;
		if (!unitId || loading) return;
		loading = true;
		error = null;
		try {
			const response = await api.evaluateSafetyCheck({
				checkType: 'STANDARDS',
				unitId,
				criteriaKey: 'VIETGAP_INTERNAL',
			});
			const unit = units.find((item) => item.id === unitId);
			const run: AssessmentRun = {
				id: response.checkId,
				checkedAt: new Date(),
				unitLabel: unit?.label ?? unitId,
				result: response,
			};
			runs = [run, ...runs.filter((item) => item.id !== run.id)].slice(0, 3);
			selectedRunId = run.id;
			onEvaluated?.();
		} catch (cause) {
			error = apiErrorMessage(cause);
		} finally {
			loading = false;
		}
	}
</script>

<section
	class={cn(
		'flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4',
		className
	)}
	aria-labelledby="farm-vietgap-heading"
>
	<header class="flex items-start gap-2.5">
		<span
			class="flex size-9 shrink-0 items-center justify-center rounded-icon-tile-sm border border-divider bg-mint-50 text-green-700"
		>
			<Icon name="nhat-ky" size={19} strokeWidth={1.75} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-1">
			<h3 id="farm-vietgap-heading" class="type-card-title m-0 text-ink">{copy.title}</h3>
			<p class="m-0 type-caption text-ink-2">{copy.subtitle}</p>
		</div>
	</header>

	{#if units.length === 0}
		<EmptyState title={copy.emptyUnitsTitle} description={copy.emptyUnitsDescription} />
	{:else}
		<div class="flex flex-col gap-2">
			<SelectCombobox
				label={copy.unitLabel}
				options={unitOptions}
				value={selectedUnitId}
				placeholder={copy.unitPlaceholder}
				disabled={loading}
				onchange={(value) => (selectedUnitId = value)}
			/>
			<Button variant="primary" size="m" full loading={loading} onclick={runEvaluation}>
				{#if loading}
					{copy.running}
				{:else if result}
					{copy.rerun}
				{:else}
					{copy.run}
				{/if}
			</Button>
		</div>

		{#if loading}
			<div class="flex flex-col gap-2" role="status">
				<Skeleton class="h-16 w-full rounded-block" />
				<Skeleton class="h-24 w-full rounded-block" />
				<p class="m-0 type-caption text-ink-2">{copy.loading}</p>
			</div>
		{:else if error}
			<InlineBanner
				tone="danger"
				title={copy.errorTitle}
				description={error}
				actionLabel={copy.retry}
				onAction={() => void runEvaluation()}
			/>
		{:else if selectedRun && result && overall}
			{#if runs.length > 1}
				<div class="flex flex-col gap-1.5">
					<span class="type-caption font-medium text-ink-2">{copy.historyTitle}</span>
					<div class="flex flex-wrap gap-2">
						{#each runs as run (run.id)}
							{@const active = selectedRun.id === run.id}
							<button
								type="button"
								aria-pressed={active}
								class={cn(
									'min-h-11 rounded-pill border px-3 text-13 transition-colors active:bg-surface-fill',
									active
										? 'border-green-action bg-mint-50 font-medium text-green-700'
										: 'border-card-border bg-white text-ink-2'
								)}
								onclick={() => (selectedRunId = run.id)}
							>
								{run.unitLabel} · {formatTime(run.checkedAt)} · {copy.verdictLabels[run.result.verdict] ?? run.result.verdict}
							</button>
						{/each}
					</div>
				</div>
			{/if}

			<div class="flex flex-col gap-2.5 rounded-block border border-line-soft bg-surface-tint p-3">
				<div class="flex flex-wrap items-center gap-2">
					<Badge tone={overall.tone} compact>{overall.label}</Badge>
					<span class="type-caption text-ink-2">
						{copy.verdictLabels[result.verdict] ?? result.verdict}
					</span>
				</div>
				<p class="m-0 type-body text-ink">{overall.description}</p>
				<span class="type-caption text-ink-2">
					{selectedRun.unitLabel} · {copy.runAt} {formatTime(selectedRun.checkedAt)}
				</span>
				{#if criteriaMeta?.key}
					<span class="type-caption text-ink-2">
						{copy.criteriaLabel}: {criteriaMeta.key}
						{#if criteriaMeta.version !== undefined}
							· {copy.versionLabel} {criteriaMeta.version}
						{/if}
						· {copy.policyLabel} {result.policyVersion}
						· {copy.rulePackLabel} {result.rulePackVersion}
					</span>
				{:else}
					<span class="type-caption text-ink-2">
						{copy.policyLabel} {result.policyVersion} · {copy.rulePackLabel}
						{result.rulePackVersion}
					</span>
				{/if}
				<DataCompletenessMeter
					value={result.dataCompleteness}
					label={copy.completenessLabel}
					hint={`${result.dataCompleteness}% dữ liệu cần thiết đã có.`}
				/>
				{#if result.reasonCodes.length > 0}
					<div class="flex flex-col gap-1">
						<span class="type-caption font-medium text-ink-2">{copy.reasonCodesLabel}</span>
						<ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
							{#each result.reasonCodes as code (code)}
								<li>
									<Badge tone="neutral" compact showIcon={false}>{code}</Badge>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			</div>

			{#if checklist.length === 0}
				<p class="m-0 rounded-block border border-card-border-soft bg-white p-3 type-body text-ink-2">
					{copy.overallLabels.noChecklistDetail}
				</p>
			{:else}
				<div class="flex flex-col gap-2">
					<h4 class="m-0 text-15 font-semibold text-ink">
						{copy.checklistTitle} ({checklist.length})
					</h4>
					<ul class="m-0 flex list-none flex-col gap-2.5 p-0">
						{#each checklist as item (item.key)}
							{@const hint = item.status === 'Đạt' ? undefined : guidanceFor(item)}
							<li
								class="flex flex-col gap-2 rounded-block border border-line-soft bg-white p-3"
								data-status={item.status}
							>
								<div class="flex items-start justify-between gap-2">
									<div class="flex min-w-0 flex-1 flex-col gap-0.5">
										<span class="text-15 font-semibold text-ink">{item.title}</span>
										<span class="type-caption text-ink-2">Mã: {item.key}</span>
									</div>
									<Badge tone={statusTone(item.status)} compact>{item.status}</Badge>
								</div>
								{#if item.description}
									<p class="m-0 type-caption text-ink-2">{item.description}</p>
								{/if}
								{#if hint}
									<p class="m-0 type-caption text-green-700">
										{copy.guidancePrefix} {hint}
									</p>
								{/if}
								{#if item.reasonCodes.length > 0}
									<ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
										{#each item.reasonCodes as code (code)}
											<li>
												<span
													class="rounded-md bg-surface-fill px-1.5 py-0.5 text-12 font-medium text-ink-2"
												>
													{code}
												</span>
											</li>
										{/each}
									</ul>
								{/if}
								<div class="flex flex-col gap-1 border-t border-line-soft pt-2">
									<span class="type-caption font-medium text-ink-2">{copy.evidenceLabel}</span>
									{#if item.evidenceRefs.length === 0}
										<span class="type-caption text-ink-2">{copy.noEvidence}</span>
									{:else}
										<ul class="m-0 flex list-none flex-col gap-0.5 p-0">
											{#each item.evidenceRefs as ref, index (`${item.key}-${index}`)}
												<li class="break-all type-caption text-ink-2">
													{formatEvidenceRef(ref)}
												</li>
											{/each}
										</ul>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			<DisclaimerNote text={disclaimerText} />
		{:else}
			<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
				{copy.emptyResult}
			</p>
			<DisclaimerNote text={copy.disclaimer} />
		{/if}
	{/if}
</section>
