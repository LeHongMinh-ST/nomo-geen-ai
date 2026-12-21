<script lang="ts">
	import { Button, Card, InlineBanner } from '#lib/components';
	import {
		type CompleteSummaryItem,
		type CompleteTaskItem,
		GoalSelector,
		type GpsState,
		LocationPicker,
		OnboardingCompleteCard,
		PhoneLoginForm,
		ProductionDetailForm,
		ProductionTypeSelector,
		type ProductionUnitDraft,
		SensitiveGroupSelector,
		type SpeciesOption,
		SpeciesPicker,
		StartChoiceCard,
		type StartChoiceValue,
	} from '#lib/features/onboarding';
	import {
		HOUSEHOLD_GOAL_CODES,
		SENSITIVE_GROUP_CODES,
	} from '#lib/kernel/household-profile';
	import {
		communeOptions,
		completeSummarySample,
		completeTasksSample,
		productionOptions,
		provinceOptions,
		speciesOptions,
	} from './pwa-samples';

	type Step = 'choice' | 'location' | 'production' | 'species' | 'detail' | 'goal' | 'complete';

	let step = $state<Step>('choice');
	let choice = $state<StartChoiceValue | ''>('');
	let province = $state('');
	let commune = $state('');
	let gpsState = $state<GpsState>('idle');
	let latitude = $state<number | null>(null);
	let longitude = $state<number | null>(null);
	let productionTypes = $state<string[]>([]);
	let selectedSpecies = $state<string[]>([]);
	let units = $state<ProductionUnitDraft[]>([]);
	let detailIndex = $state(0);
	let goals = $state<string[]>([HOUSEHOLD_GOAL_CODES.familyFood]);
	let sensitiveGroups = $state<string[]>([SENSITIVE_GROUP_CODES.children]);
	let loginNotice = $state('');

	const communes = $derived(communeOptions[province] ?? []);
	const regionLabel = $derived(
		province === 'ha_noi' ? 'Đồng bằng Bắc Bộ' : province ? 'Vùng trung du' : ''
	);
	const currentUnit = $derived(units[detailIndex]);
	const progressLabel = $derived.by(() => {
		const map: Record<Step, string> = {
			choice: 'Bước 0/5 · Chọn cách bắt đầu',
			location: 'Bước 1/5 · Vị trí',
			production: 'Bước 2/5 · Loại hình sản xuất',
			species: 'Bước 3/5 · Cây trồng, vật nuôi',
			detail: 'Bước 4/5 · Chi tiết từng loại',
			goal: 'Bước 5/5 · Mục tiêu & người cần chú ý',
			complete: 'Hoàn tất',
		};
		return map[step];
	});

	function defaultUnit(option: SpeciesOption): ProductionUnitDraft {
		return {
			id: `unit-${option.value}`,
			domain: option.domain,
			speciesId: option.value,
			label: option.label,
			crop: {
				area: null,
				areaUnit: 'm²',
				plantCount: null,
				startDate: '',
				stage: '',
				note: '',
			},
			herd: {
				purpose: 'meat',
				headCount: null,
				startDate: '',
				ageDays: null,
				vaccinated: false,
				vaccineNote: '',
			},
			pond: {
				pondType: 'earth',
				area: null,
				areaUnit: 'm²',
				depthM: null,
				aerated: false,
				stockingSpecies: '',
				stockingDate: '',
				stockingCount: null,
				fingerlingSize: '',
			},
		};
	}

	function startChoice(value: StartChoiceValue) {
		choice = value;
		if (value === 'declare_farm') step = 'location';
		else {
			choice = 'use_now';
		}
	}

	function requestGps() {
		gpsState = 'requesting';
		latitude = 21.028511;
		longitude = 105.804817;
		gpsState = 'granted';
	}

	function nextFromProduction() {
		step = 'species';
	}

	function continueSpecies() {
		const chosen = speciesOptions
			.filter((option) => selectedSpecies.includes(option.value))
			.map(defaultUnit);
		units = chosen.length > 0 ? chosen : [defaultUnit(speciesOptions[0])];
		detailIndex = 0;
		step = 'detail';
	}

	function updateUnit(next: ProductionUnitDraft) {
		units = units.map((unit, index) => (index === detailIndex ? next : unit));
	}

	function nextDetail() {
		if (detailIndex < units.length - 1) {
			detailIndex += 1;
			return;
		}
		step = 'goal';
	}

	function finish() {
		step = 'complete';
	}

	function resetFlow() {
		step = 'choice';
		choice = '';
		province = '';
		commune = '';
		gpsState = 'idle';
		latitude = null;
		longitude = null;
		productionTypes = [];
		selectedSpecies = [];
		units = [];
		detailIndex = 0;
		goals = [HOUSEHOLD_GOAL_CODES.familyFood];
		sensitiveGroups = [SENSITIVE_GROUP_CODES.children];
	}

	const summary = $derived<CompleteSummaryItem[]>([
		{ label: 'Cây trồng', value: String(units.filter((u) => u.domain === 'crop').length) },
		{ label: 'Đàn', value: String(units.filter((u) => u.domain === 'herd').length) },
		{ label: 'Ao cá', value: String(units.filter((u) => u.domain === 'pond').length) },
	]);
	const tasks = $derived<CompleteTaskItem[]>(completeTasksSample);
	const locationLabel = $derived(
		[communeOptions[province]?.find((item) => item.value === commune)?.label, provinceOptions.find((item) => item.value === province)?.label]
			.filter(Boolean)
			.join(', ')
	);

	function handleLoginRequest(phone: string) {
		loginNotice = `Đã gửi OTP mẫu tới +84 ${phone}.`;
	}

	function handleLoginVerify(phone: string, otp: string) {
		loginNotice = `Đăng nhập mẫu thành công cho +84 ${phone} với mã ${otp}.`;
	}
</script>

<div class="flex flex-col gap-4">
	<section aria-label="Luồng onboarding mẫu">
	<Card class="flex flex-col gap-3 rounded-card p-4">
		<div class="flex items-center justify-between gap-2">
			<h3 class="type-card-title m-0 text-ink">Luồng onboarding mẫu</h3>
			<span class="type-caption text-ink-2" role="status">{progressLabel}</span>
		</div>

		{#if step === 'choice'}
			<div class="flex flex-col gap-2">
				<StartChoiceCard
					choice="declare_farm"
					selected={choice === 'declare_farm'}
					onchoose={startChoice}
				/>
				<StartChoiceCard
					choice="use_now"
					selected={choice === 'use_now'}
					onchoose={startChoice}
				/>
				{#if choice === 'use_now'}
					<InlineBanner
						tone="safe"
						description="Đã chọn Dùng ngay — mở Trang chủ chưa khai báo và vẫn dùng AI/chẩn đoán/đọc nhãn."
					/>
				{/if}
			</div>
		{:else if step === 'location'}
			<LocationPicker
				provinces={provinceOptions}
				communes={communes}
				bind:provinceValue={province}
				bind:communeValue={commune}
				{gpsState}
				{latitude}
				{longitude}
				{regionLabel}
				climateNote={regionLabel ? 'Mùa vụ phù hợp: rau ăn lá, gà thả vườn.' : ''}
				onRequestGps={requestGps}
			/>
			<Button
				variant="primary"
				size="l"
				full
				disabled={!province || !commune}
				onclick={() => (step = 'production')}
			>
				Tiếp tục
			</Button>
		{:else if step === 'production'}
			<ProductionTypeSelector
				options={productionOptions}
				bind:values={productionTypes}
				onchange={() => {}}
			/>
			<Button variant="primary" size="l" full onclick={nextFromProduction}>Tiếp tục</Button>
		{:else if step === 'species'}
			<SpeciesPicker
				options={speciesOptions}
				bind:values={selectedSpecies}
				onCapture={() => {}}
				onAddCustom={() => {}}
			/>
			<Button variant="primary" size="l" full onclick={continueSpecies}>
				Tiếp tục
			</Button>
		{:else if step === 'detail' && currentUnit}
			<ProductionDetailForm
				unit={currentUnit}
				speciesOptions={speciesOptions.filter((item) => item.domain === 'pond')}
				index={detailIndex + 1}
				total={units.length}
				onchange={updateUnit}
			/>
			<Button variant="primary" size="l" full onclick={nextDetail}>
				{detailIndex < units.length - 1 ? 'Loại tiếp theo' : 'Tiếp tục'}
			</Button>
		{:else if step === 'goal'}
			<GoalSelector bind:values={goals} />
			<SensitiveGroupSelector bind:values={sensitiveGroups} />
			<Button variant="primary" size="l" full onclick={finish}>Hoàn tất khai báo</Button>
		{:else if step === 'complete'}
			<OnboardingCompleteCard
				farmName="Vườn nhà cô Lan"
				locationLabel={locationLabel}
				{regionLabel}
				summary={summary.length > 0 ? summary : completeSummarySample}
				{tasks}
				onViewSchedule={() => {}}
				onGoHome={resetFlow}
			/>
		{/if}

		{#if step !== 'choice'}
			<div class="flex flex-wrap gap-2">
				<Button variant="tonal-green" size="m" onclick={resetFlow}>Bắt đầu lại luồng onboarding</Button>
			</div>
		{/if}
	</Card>
	</section>

	<section aria-label="Đăng nhập số điện thoại và OTP mẫu">
	<Card class="flex flex-col gap-3 rounded-card p-4">
		<h3 class="type-card-title m-0 text-ink">Đăng nhập số điện thoại & OTP mẫu</h3>
		<PhoneLoginForm
			onRequestOtp={handleLoginRequest}
			onVerify={handleLoginVerify}
			onResend={handleLoginRequest}
		/>
		{#if loginNotice}
			<InlineBanner tone="safe" description={loginNotice} />
		{/if}
	</Card>
	</section>
</div>
