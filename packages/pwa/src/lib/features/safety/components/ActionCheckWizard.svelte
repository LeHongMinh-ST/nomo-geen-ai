<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import DateTimePicker from '#lib/components/DateTimePicker.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import TimeSlotPicker, { type TimeSlotValue } from '#lib/components/TimeSlotPicker.svelte';
	import type { WizardStep } from '#lib/components/types';
	import VerdictCard from '#lib/components/VerdictCard.svelte';
	import WizardStepper from '#lib/components/WizardStepper.svelte';
	import { cn } from '#lib/utils/cn';
	import { defaultActionTypes, defaultDoseUnits, safetyCopy } from '../constants';
	import type {
		ActionCheckVerdict,
		ActionTypeOption,
		AlternativePlan,
		DoseChange,
		DoseUnit,
		ProductOption,
		ProductSource,
		SafetyWindowData,
		TargetOption,
		WeatherAdvice
	} from '../types';
	import ActionTypePicker from './ActionTypePicker.svelte';
	import AlternativePlanList from './AlternativePlanList.svelte';
	import DoseInput from './DoseInput.svelte';
	import ProductPicker from './ProductPicker.svelte';
	import RuleCheckList from './RuleCheckList.svelte';
	import SafetyWindowCard from './SafetyWindowCard.svelte';
	import TargetPicker from './TargetPicker.svelte';
	import WeatherWindowAdvice from './WeatherWindowAdvice.svelte';

	interface Props {
		step?: 1 | 2 | 3 | 4;
		title?: string;
		actionTypes?: ActionTypeOption[];
		actionValue?: string;
		onActionSelect?: (value: string, option: ActionTypeOption) => void;
		targets?: TargetOption[];
		targetValue?: string;
		targetLoading?: boolean;
		targetError?: string;
		onTargetSelect?: (id: string, option: TargetOption) => void;
		onSearchTargets?: (query: string) => void;
		onRetryTargets?: () => void;
		products?: ProductOption[];
		productValue?: string;
		productSource?: ProductSource;
		productLoading?: boolean;
		productError?: string;
		onProductSelect?: (id: string, option: ProductOption) => void;
		onProductSourceChange?: (source: ProductSource) => void;
		onCaptureLabel?: () => void;
		onSearchProducts?: (query: string) => void;
		onRetryProducts?: () => void;
		doseValue?: number | null;
		doseUnit?: string;
		doseUnits?: DoseUnit[];
		recommendedMin?: number | null;
		recommendedMax?: number | null;
		recommendedUnit?: string;
		doseApprox?: boolean;
		onDoseChange?: (change: DoseChange) => void;
		timeSlot?: TimeSlotValue;
		customDateTime?: string;
		weather?: WeatherAdvice | null;
		weatherLoading?: boolean;
		weatherError?: string;
		onTimeSlotChange?: (value: TimeSlotValue) => void;
		onCustomTimeChange?: (value: string) => void;
		onUseSuggestedTime?: () => void;
		onRetryWeather?: () => void;
		verdict?: ActionCheckVerdict | null;
		verdictLoading?: boolean;
		verdictError?: string;
		onRetryVerdict?: () => void;
		onConfirm?: () => void;
		onSecondaryAction?: () => void;
		onSelectAlternative?: (plan: AlternativePlan) => void;
		onOpenSafetyDetail?: (window: SafetyWindowData) => void;
		offline?: boolean;
		loading?: boolean;
		error?: string;
		disabled?: boolean;
		onStepChange?: (step: 1 | 2 | 3 | 4) => void;
		onBack?: () => void;
		onContinue?: (next: 1 | 2 | 3 | 4) => void;
		onSubmit?: () => void;
		class?: string;
	}

	let {
		step = $bindable<1 | 2 | 3 | 4>(1),
		title = safetyCopy.wizard.title,
		actionTypes = defaultActionTypes,
		actionValue = $bindable(''),
		onActionSelect,
		targets = [],
		targetValue = $bindable(''),
		targetLoading = false,
		targetError,
		onTargetSelect,
		onSearchTargets,
		onRetryTargets,
		products = [],
		productValue = $bindable(''),
		productSource = $bindable<ProductSource>('inventory'),
		productLoading = false,
		productError,
		onProductSelect,
		onProductSourceChange,
		onCaptureLabel,
		onSearchProducts,
		onRetryProducts,
		doseValue = $bindable<number | null>(null),
		doseUnit = $bindable(''),
		doseUnits = defaultDoseUnits,
		recommendedMin = null,
		recommendedMax = null,
		recommendedUnit,
		doseApprox = false,
		onDoseChange,
		timeSlot = $bindable<TimeSlotValue>('now'),
		customDateTime = $bindable(''),
		weather,
		weatherLoading = false,
		weatherError,
		onTimeSlotChange,
		onCustomTimeChange,
		onUseSuggestedTime,
		onRetryWeather,
		verdict,
		verdictLoading = false,
		verdictError,
		onRetryVerdict,
		onConfirm,
		onSecondaryAction,
		onSelectAlternative,
		onOpenSafetyDetail,
		offline = false,
		loading = false,
		error,
		disabled = false,
		onStepChange,
		onBack,
		onContinue,
		onSubmit,
		class: className = ''
	}: Props = $props();

	const formatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
	const wizardSteps = $derived<WizardStep[]>(safetyCopy.wizard.steps.map((item) => ({ ...item })));

	const selectedAction = $derived(actionTypes.find((option) => option.value === actionValue));
	const selectedTarget = $derived(targets.find((option) => option.id === targetValue));
	const selectedProduct = $derived(products.find((option) => option.id === productValue));
	const needsProduct = $derived(selectedAction?.requiresProduct !== false);
	const selectedDoseUnit = $derived(doseUnit || doseUnits[0]?.value || '');

	const canContinueStep1 = $derived(Boolean(actionValue));
	const canContinueStep2 = $derived(
		Boolean(targetValue) &&
			(!needsProduct ||
				(Boolean(productValue) &&
					doseValue != null &&
					Number.isFinite(doseValue) &&
					doseValue > 0))
	);

	const doseSummary = $derived(
		doseValue != null && Number.isFinite(doseValue)
			? `${formatter.format(doseValue)} ${selectedDoseUnit}`
			: safetyCopy.wizard.reviewNotSelected
	);
	const timeSummary = $derived.by(() => {
		if (timeSlot === 'now') return safetyCopy.timeSlot.now;
		if (timeSlot === 'morning') return safetyCopy.timeSlot.morning;
		if (timeSlot === 'afternoon') return safetyCopy.timeSlot.afternoon;
		return customDateTime || safetyCopy.timeSlot.customLabel;
	});

	const reviewRows = $derived([
		{
			label: safetyCopy.wizard.reviewAction,
			value: selectedAction?.label ?? safetyCopy.wizard.reviewNotSelected
		},
		{
			label: safetyCopy.wizard.reviewTarget,
			value: selectedTarget?.name ?? safetyCopy.wizard.reviewNotSelected
		},
		...(needsProduct
			? [
					{
						label: safetyCopy.wizard.reviewProduct,
						value: selectedProduct?.name ?? safetyCopy.wizard.reviewNotSelected
					},
					{ label: safetyCopy.wizard.reviewDose, value: doseSummary }
				]
			: []),
		{ label: safetyCopy.wizard.reviewTime, value: timeSummary }
	]);

	const verdictContext = $derived(
		[selectedAction?.label, selectedTarget?.name].filter(Boolean).join(' · ') ||
			safetyCopy.verdict.safeContext
	);
	const primaryLabel = $derived(
		verdict && onConfirm
			? (verdict.primaryLabel ??
				(verdict.level === 'C'
					? safetyCopy.wizard.confirmWarningDefault
					: safetyCopy.wizard.confirmDefault))
			: undefined
	);
	const secondaryLabel = $derived(
		verdict && onSecondaryAction
			? (verdict.secondaryLabel ?? safetyCopy.wizard.secondaryChangeTime)
			: undefined
	);

	function setStep(next: 1 | 2 | 3 | 4) {
		if (disabled) return;
		step = next;
		onStepChange?.(next);
	}

	function goNext(next: 1 | 2 | 3 | 4) {
		setStep(next);
		onContinue?.(next);
	}

	function handleBack() {
		if (disabled || step <= 1) return;
		const prev = (step - 1) as 1 | 2 | 3;
		setStep(prev);
		onBack?.();
	}

	function handleActionSelect(value: string, option: ActionTypeOption) {
		actionValue = value;
		productValue = '';
		doseValue = null;
		onActionSelect?.(value, option);
	}

	function handleTargetSelect(id: string, option: TargetOption) {
		targetValue = id;
		onTargetSelect?.(id, option);
	}

	function handleProductSelect(id: string, option: ProductOption) {
		productValue = id;
		onProductSelect?.(id, option);
	}

	function handleDoseChange(change: DoseChange) {
		onDoseChange?.(change);
	}

	function handleTimeSlotChange(value: TimeSlotValue) {
		timeSlot = value;
		onTimeSlotChange?.(value);
	}

	function handleSubmit() {
		if (disabled || loading || offline || verdictLoading) return;
		onSubmit?.();
	}

	function handleConfirm() {
		if (disabled || offline) return;
		onConfirm?.();
	}

	function handleSecondary() {
		if (disabled || offline) return;
		onSecondaryAction?.();
	}
</script>

<section
	class={cn(
		'flex flex-col gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4 text-ink',
		className
	)}
	aria-label={title}
>
	<div class="flex flex-col gap-2">
		<h2 class="type-section m-0 text-ink">{title}</h2>
		<WizardStepper
			steps={wizardSteps}
			current={step - 1}
			onBack={step > 1 ? handleBack : undefined}
		/>
	</div>

	{#if offline}
		<InlineBanner tone="warn" description={safetyCopy.common.offline} />
	{/if}
	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}

	{#if step === 1}
		<p class="m-0 type-body text-ink-2">{safetyCopy.wizard.step1Hint}</p>
		<ActionTypePicker
			options={actionTypes}
			value={actionValue}
			onselect={handleActionSelect}
			disabled={disabled || loading}
		/>
		{#if !canContinueStep1}
			<p class="m-0 type-caption text-ink-2">{safetyCopy.actionPicker.hint}</p>
		{/if}
		<Button
			variant="primary"
			size="l"
			full
			disabled={!canContinueStep1 || disabled || loading}
			onclick={() => goNext(2)}
		>
			{safetyCopy.common.continue}
		</Button>
	{:else if step === 2}
		<p class="m-0 type-body text-ink-2">{safetyCopy.wizard.step2Hint}</p>

		<TargetPicker
			options={targets}
			value={targetValue}
			onselect={handleTargetSelect}
			loading={targetLoading}
			error={targetError}
			onRetry={onRetryTargets}
			onSearch={onSearchTargets}
			disabled={disabled || loading}
		/>

		{#if needsProduct}
			<ProductPicker
				options={products}
				value={productValue}
				source={productSource}
				onSourceChange={(next) => {
					productSource = next;
					onProductSourceChange?.(next);
				}}
				onselect={handleProductSelect}
				onCaptureLabel={onCaptureLabel}
				onSearch={onSearchProducts}
				loading={productLoading}
				error={productError}
				onRetry={onRetryProducts}
				disabled={disabled || loading}
			/>
			<DoseInput
				bind:value={doseValue}
				bind:unit={doseUnit}
				units={doseUnits}
				recommendedMin={recommendedMin}
				recommendedMax={recommendedMax}
				recommendedUnit={recommendedUnit}
				approx={doseApprox}
				onchange={handleDoseChange}
				disabled={disabled || loading}
			/>
		{:else}
			<p class="m-0 rounded-block border border-card-border-soft bg-surface-tint p-3 type-body text-ink-2">
				{safetyCopy.wizard.noProductNeeded}
			</p>
		{/if}

		<TimeSlotPicker
			label={safetyCopy.timeSlot.label}
			customLabel={safetyCopy.timeSlot.customLabel}
			hint={safetyCopy.timeSlot.hint}
			value={timeSlot}
			onchange={handleTimeSlotChange}
			disabled={disabled || loading}
		/>
		{#if timeSlot === 'custom'}
			<DateTimePicker
				label={safetyCopy.timeSlot.customPickerLabel}
				mode="datetime"
				bind:value={customDateTime}
				disabled={disabled || loading}
				onchange={(value) => onCustomTimeChange?.(value)}
			/>
		{/if}

		<WeatherWindowAdvice
			advice={weather}
			loading={weatherLoading}
			error={weatherError}
			onRetry={onRetryWeather}
			onUseSuggestedTime={onUseSuggestedTime}
			disabled={disabled || loading}
		/>

		{#if !canContinueStep2}
			<p class="m-0 type-caption text-ink-2">{safetyCopy.wizard.step2NextDisabled}</p>
		{/if}
		<Button
			variant="primary"
			size="l"
			full
			disabled={!canContinueStep2 || disabled || loading}
			onclick={() => goNext(3)}
		>
			{safetyCopy.common.continue}
		</Button>
	{:else if step === 3}
		<div class="flex flex-col gap-2">
			<h3 class="m-0 text-17 font-semibold text-ink">{safetyCopy.wizard.step3Title}</h3>
			<p class="m-0 type-caption text-ink-2">{safetyCopy.wizard.step3Hint}</p>
		</div>
		<dl class="m-0 flex flex-col gap-2 rounded-block border border-card-border-soft bg-surface-tint p-3">
			{#each reviewRows as row (row.label)}
				<div class="flex items-start justify-between gap-3 border-b border-line-soft pb-2 last:border-0 last:pb-0">
					<dt class="type-caption text-ink-2">{row.label}</dt>
					<dd class="m-0 text-right text-15 font-medium text-ink">{row.value}</dd>
				</div>
			{/each}
		</dl>
		{#if verdictError}
			<InlineBanner
				tone="danger"
				title={safetyCopy.wizard.resultErrorTitle}
				description={verdictError || safetyCopy.wizard.resultErrorDetail}
				actionLabel={onRetryVerdict ? safetyCopy.common.retry : undefined}
				onAction={onRetryVerdict}
			/>
		{/if}
		{#if offline}
			<InlineBanner tone="warn" description={safetyCopy.wizard.offlineSubmit} />
		{/if}
		{#if onSubmit}
			<Button
				variant="primary"
				size="l"
				full
				loading={verdictLoading}
				disabled={disabled || loading || offline || verdictLoading || !canContinueStep2}
				onclick={handleSubmit}
			>
				{verdictLoading ? safetyCopy.wizard.submitting : safetyCopy.wizard.submit}
			</Button>
		{/if}
		{#if verdict && !verdictLoading}
			<Button variant="tonal-green" size="m" full onclick={() => goNext(4)}>
				{safetyCopy.wizard.viewVerdict}
			</Button>
		{/if}
	{:else}
		{#if verdictLoading}
			<div
				role="status"
				class="flex flex-col gap-3 rounded-card border-[1.5px] border-card-border bg-white p-4"
			>
				<Skeleton class="h-5 w-1/2" />
				<Skeleton class="h-4 w-full" />
				<Skeleton class="h-4 w-2/3" />
				<p class="m-0 type-caption text-ink-2">{safetyCopy.wizard.submitting}</p>
			</div>
		{:else if verdictError}
			<InlineBanner
				tone="danger"
				title={safetyCopy.wizard.resultErrorTitle}
				description={verdictError || safetyCopy.wizard.resultErrorDetail}
				actionLabel={onRetryVerdict ? safetyCopy.common.retry : undefined}
				onAction={onRetryVerdict}
			/>
		{:else if verdict}
			<VerdictCard
				level={verdict.level}
				label={safetyCopy.verdict.levels[verdict.level]}
				context={verdictContext}
				verdict={verdict.conclusion}
				criteria={verdict.criteria}
				ctaLabel={primaryLabel}
				onCta={handleConfirm}
				secondaryCtaLabel={secondaryLabel}
				onSecondaryCta={handleSecondary}
				disclaimer={verdict.disclaimer ?? safetyCopy.disclaimer.default}
				disabled={disabled || offline}
			/>

			{#if verdict.reasons !== undefined}
				<RuleCheckList items={verdict.reasons} />
			{/if}

			{#if (verdict.alternatives && verdict.alternatives.length > 0) || verdict.level === 'C'}
				<AlternativePlanList
					plans={verdict.alternatives ?? []}
					onselect={onSelectAlternative}
					disabled={disabled || offline}
				/>
			{/if}

			{#if verdict.safetyWindow}
				<SafetyWindowCard
					data={verdict.safetyWindow}
					onOpenDetail={
						onOpenSafetyDetail ? () => onOpenSafetyDetail(verdict.safetyWindow as SafetyWindowData) : undefined
					}
					disabled={disabled || offline}
				/>
			{/if}
		{:else}
			<EmptyState
				title={safetyCopy.wizard.emptyVerdict}
				description={safetyCopy.wizard.emptyVerdictDetail}
			/>
		{/if}
	{/if}
</section>
