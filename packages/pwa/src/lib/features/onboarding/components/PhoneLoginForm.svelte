<script lang="ts">
	import {
		Button,
		InlineBanner,
		OtpInput,
		PhoneField,
		ResendTimer
	} from '#lib/components';
	import { cn } from '#lib/utils/cn';
	import { onboardingFlowCopy } from '../constants';

	type Step = 'phone' | 'otp';

	interface Props {
		step?: Step;
		phone?: string;
		otp?: string;
		cooldown?: number;
		loading?: boolean;
		disabled?: boolean;
		error?: string;
		cooldownSeconds?: number;
		showTitle?: boolean;
		class?: string;
		onRequestOtp?: (phone: string) => void;
		onVerify?: (phone: string, otp: string) => void;
		onResend?: (phone: string) => void;
		onChangePhone?: () => void;
	}

	let {
		step = $bindable<Step>('phone'),
		phone = $bindable(''),
		otp = $bindable(''),
		cooldown = 60,
		loading = false,
		disabled = false,
		error,
		cooldownSeconds = 60,
		showTitle = true,
		class: className = '',
		onRequestOtp,
		onVerify,
		onResend,
		onChangePhone
	}: Props = $props();

	let phoneError = $state('');
	let otpError = $state('');
	let sentTo = $state('');

	const copy = onboardingFlowCopy.phoneLogin;

	$effect(() => {
		void phone;
		phoneError = '';
	});

	function normalizedPhone(value: string): string {
		return value.replace(/[^\d]/g, '');
	}

	function requestOtp() {
		if (disabled || loading) return;
		const normalized = normalizedPhone(phone);
		if (!normalized) {
			phoneError = copy.phoneRequired;
			return;
		}
		if (!/^[0-9]{9,10}$/.test(normalized)) {
			phoneError = copy.phoneInvalid;
			return;
		}
		phoneError = '';
		sentTo = normalized;
		step = 'otp';
		onRequestOtp?.(normalized);
	}

	function verify() {
		if (disabled || loading) return;
		const cleanOtp = otp.replace(/\D/g, '');
		if (cleanOtp.length !== 6) {
			otpError = copy.otpRequired;
			return;
		}
		otpError = '';
		onVerify?.(normalizedPhone(sentTo || phone), cleanOtp);
	}

	function changePhone() {
		step = 'phone';
		otp = '';
		otpError = '';
		onChangePhone?.();
	}

	function resend() {
		if (disabled || loading) return;
		otp = '';
		otpError = '';
		onResend?.(normalizedPhone(sentTo || phone));
	}
</script>

<section class={cn('flex flex-col gap-4', className)} aria-label={copy.title}>
	{#if showTitle}
		<div class="flex flex-col gap-1">
			<h1 class="type-screen-title m-0 text-ink">{copy.title}</h1>
			<p class="type-body m-0 text-ink-2">
				{step === 'phone' ? copy.phoneHint : copy.otpHint(sentTo || phone)}
			</p>
		</div>
	{/if}

	{#if error}
		<InlineBanner tone="danger" description={error} />
	{/if}

	{#if step === 'phone'}
		<PhoneField
			bind:value={phone}
			label={copy.phoneLabel}
			placeholder={copy.phonePlaceholder}
			error={phoneError}
			disabled={disabled || loading}
		/>
		<Button
			variant="primary"
			size="l"
			full
			loading={loading}
			disabled={disabled || !onRequestOtp}
			onclick={requestOtp}
		>
			{loading ? copy.requestingOtp : copy.requestOtp}
		</Button>
	{:else}
		<div class="flex flex-col gap-2">
			<span class="text-15 font-medium text-ink">{copy.otpLabel}</span>
			<OtpInput
				bind:value={otp}
				length={6}
				error={otpError}
				ariaLabel={copy.otpLabel}
				disabled={disabled || loading}
				oninput={() => (otpError = '')}
				oncomplete={() => {
					if (onVerify) verify();
				}}
			/>
		</div>
		<Button
			variant="primary"
			size="l"
			full
			loading={loading}
			disabled={disabled || !onVerify}
			onclick={verify}
		>
			{loading ? copy.verifying : copy.verify}
		</Button>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<ResendTimer
				cooldown={cooldownSeconds || cooldown}
				label={copy.resendLabel}
				disabled={disabled || loading || !onResend}
				onResend={resend}
			/>
			<button
				type="button"
				disabled={disabled || loading}
				class="min-h-11 rounded-pill px-3 text-15 font-medium text-blue-600 disabled:opacity-50"
				onclick={changePhone}
			>
				{copy.changePhone}
			</button>
		</div>
	{/if}
	<p class="m-0 type-caption text-ink-2">{copy.demoNote}</p>
</section>
