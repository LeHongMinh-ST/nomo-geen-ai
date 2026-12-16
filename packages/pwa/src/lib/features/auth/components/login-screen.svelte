<script lang="ts">
	import {
		Button,
		HeaderLandscape,
		Icon,
		SegmentedTabs,
		type SegmentItem,
		TextField,
		TextLink,
	} from '#lib/components';
	import { asset } from '$app/paths';
	import { authCopy, type LoginMode, type SocialChannel, socialChannels } from '../constants';
	import {
		formatVnPhoneInput,
		getPhoneError,
		isValidVnPhone,
		validateAccount,
	} from '../validation';

	let mode = $state<LoginMode>('phone');
	let phone = $state('');
	let phoneError = $state('');
	let username = $state('');
	let usernameError = $state('');
	let password = $state('');
	let passwordError = $state('');
	let showPassword = $state(false);
	let notice = $state('');

	const tabs: SegmentItem[] = authCopy.tabs.map((tab) => ({ ...tab }));
	const phoneValid = $derived(isValidVnPhone(phone));
	const subtitle = $derived(
		mode === 'phone' ? authCopy.phone.subtitle : authCopy.account.subtitle,
	);

	function clearFeedback(): void {
		notice = '';
	}

	function handleModeChange(next: string): void {
		mode = next === 'account' ? 'account' : 'phone';
		phoneError = '';
		usernameError = '';
		passwordError = '';
		clearFeedback();
	}

	function handlePhoneInput(event: Event): void {
		const input = event.currentTarget as HTMLInputElement;
		phone = formatVnPhoneInput(input.value);
		phoneError = '';
		clearFeedback();
	}

	function handleUsernameInput(): void {
		usernameError = '';
		clearFeedback();
	}

	function handlePasswordInput(): void {
		passwordError = '';
		clearFeedback();
	}

	function submitPhone(event: SubmitEvent): void {
		event.preventDefault();
		const error = getPhoneError(phone);
		phoneError = error ?? '';
		clearFeedback();
		if (error) return;
		notice = authCopy.feedback.phoneReady;
	}

	function submitAccount(event: SubmitEvent): void {
		event.preventDefault();
		const errors = validateAccount(username, password);
		usernameError = errors.username ?? '';
		passwordError = errors.password ?? '';
		clearFeedback();
		if (usernameError || passwordError) return;
		notice = authCopy.feedback.accountReady;
	}

	function handleSocial(provider: SocialChannel): void {
		clearFeedback();
		const label =
			socialChannels.find((channel) => channel.id === provider)?.label ?? provider;
		notice = authCopy.feedback.socialPending(label);
	}

	function handleForgotPassword(): void {
		clearFeedback();
		notice = authCopy.feedback.forgotPending;
	}
</script>

<svelte:head>
	<title>{authCopy.metaTitle}</title>
	<meta name="description" content={authCopy.metaDescription} />
</svelte:head>

<div class="app-frame flex min-h-dvh flex-col bg-white">
	<div class="relative h-[250px] shrink-0 overflow-hidden">
		<HeaderLandscape class="absolute inset-x-0 top-0 h-full w-full" />
		<div class="safe-top-login relative z-10 flex flex-col items-center px-5 text-center">
			<img
				src={asset('logo-nomogreen.webp')}
				alt={authCopy.logoAlt}
				width="167"
				height="30"
				class="block h-[30px] w-[167px]"
			/>
			<p class="type-caption m-0 mt-1.5 text-ink-2">{authCopy.tagline}</p>
		</div>
	</div>

	<div class="safe-pb-login relative z-20 -mt-3 flex flex-1 flex-col rounded-t-[28px] bg-white px-5 pt-5">
		<h1 class="type-display m-0 text-ink">{authCopy.title}</h1>
		<p class="type-body m-0 mt-1 text-ink-2">{subtitle}</p>

		<SegmentedTabs
			items={tabs}
			value={mode}
			ariaLabel={authCopy.tabsLabel}
			onchange={handleModeChange}
			class="mt-3"
		/>

		<div
			role="tabpanel"
			aria-label={mode === 'phone'
				? 'Đăng nhập bằng số điện thoại'
				: 'Đăng nhập bằng tài khoản'}
			class="mt-4"
		>
			{#if mode === 'phone'}
				{#snippet phoneTrailing()}
					{#if phoneValid}
						<span
							class="flex size-6 items-center justify-center rounded-pill bg-green-600 text-white"
							role="img"
							aria-label={authCopy.phone.validLabel}
						>
							<Icon name="check" size={14} strokeWidth={2.5} class="text-white" />
						</span>
					{/if}
				{/snippet}

				<form class="animate-fade-in flex flex-col" onsubmit={submitPhone} novalidate>
					<TextField
						bind:value={phone}
						label={authCopy.phone.label}
						prefix={authCopy.phone.prefix}
						placeholder={authCopy.phone.placeholder}
						inputmode="tel"
						autocomplete="tel-national"
						enterkeyhint="send"
						error={phoneError || undefined}
						inputClass="text-19 font-medium tracking-[0.01em]"
						trailing={phoneTrailing}
						oninput={handlePhoneInput}
					/>
					<Button type="submit" variant="primary" size="l" full class="mt-3">
						{authCopy.phone.button}
					</Button>
				</form>
			{:else}
				{#snippet passwordTrailing()}
					<button
						type="button"
						aria-label={showPassword
							? authCopy.account.hidePasswordLabel
							: authCopy.account.showPasswordLabel}
						aria-pressed={showPassword}
						class="inline-flex min-h-11 items-center justify-center rounded-pill px-2 text-13 font-medium text-green-700 transition-transform duration-150 active:scale-95"
						onclick={() => (showPassword = !showPassword)}
					>
						{showPassword ? authCopy.account.hidePassword : authCopy.account.showPassword}
					</button>
				{/snippet}

				<form class="animate-fade-in flex flex-col" onsubmit={submitAccount} novalidate>
					<TextField
						bind:value={username}
						label={authCopy.account.usernameLabel}
						placeholder={authCopy.account.usernamePlaceholder}
						autocomplete="username"
						autocapitalize="none"
						spellcheck={false}
						enterkeyhint="next"
						error={usernameError || undefined}
						inputClass="text-17 font-medium"
						oninput={handleUsernameInput}
					/>
					<TextField
						class="mt-3"
						bind:value={password}
						label={authCopy.account.passwordLabel}
						placeholder={authCopy.account.passwordPlaceholder}
						type={showPassword ? 'text' : 'password'}
						autocomplete="current-password"
						enterkeyhint="go"
						error={passwordError || undefined}
						inputClass="text-17 font-medium"
						trailing={passwordTrailing}
						oninput={handlePasswordInput}
					/>
					<div class="flex justify-end">
						<TextLink tone="blue" onclick={handleForgotPassword}>
							{authCopy.account.forgotPassword}
						</TextLink>
					</div>
					<Button type="submit" variant="primary" size="l" full>
						{authCopy.account.button}
					</Button>
				</form>
			{/if}

			{#if notice}
				<p
					role="status"
					aria-live="polite"
					class="m-0 mt-3 rounded-block-sm bg-mint-50 px-3 py-2.5 text-13 leading-[18px] font-medium text-green-700"
				>
					{notice}
				</p>
			{/if}
		</div>

		<div class="mt-5 flex items-center gap-3" aria-hidden="true">
			<span class="h-px flex-1 bg-line"></span>
			<span class="type-caption shrink-0 text-ink-2">{authCopy.divider}</span>
			<span class="h-px flex-1 bg-line"></span>
		</div>

		<div class="mt-3 grid grid-cols-2 gap-3">
			{#each socialChannels as channel (channel.id)}
				<button
					type="button"
					aria-label={channel.ariaLabel}
					onclick={() => handleSocial(channel.id)}
					class="inline-flex h-12 items-center justify-center gap-2 rounded-pill border border-line bg-white px-4 text-15 font-medium text-ink transition-[background-color,transform] duration-150 active:scale-[0.98] active:bg-surface-tint"
				>
					{#if channel.id === 'zalo'}
						<svg viewBox="0 0 24 24" class="size-6 shrink-0" aria-hidden="true" focusable="false">
							<circle cx="12" cy="12" r="11" fill="#0068FF" />
							<path
								d="M6.6 8.1h10.8v2.7l-6.4 5h6.4v2.6H6.6v-2.6l6.4-5H6.6V8.1z"
								fill="#FFFFFF"
							/>
						</svg>
					{:else}
						<span
							class="flex size-6 shrink-0 items-center justify-center rounded-pill border border-line bg-white"
						>
							<svg viewBox="0 0 24 24" class="size-[15px]" aria-hidden="true" focusable="false">
								<path
									fill="#4285F4"
									d="M21.6 12.23c0-.71-.06-1.4-.18-2.06H12v3.9h5.38a4.6 4.6 0 0 1-2 3.02v2.5h3.23c1.89-1.74 2.99-4.3 2.99-7.36z"
								/>
								<path
									fill="#34A853"
									d="M12 22c2.7 0 4.96-.9 6.61-2.41l-3.23-2.5c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.75-5.59-4.11H3.07v2.58A10 10 0 0 0 12 22z"
								/>
								<path
									fill="#FBBC05"
									d="M6.41 13.94a6 6 0 0 1 0-3.88V7.48H3.07a10 10 0 0 0 0 9.04l3.34-2.58z"
								/>
								<path
									fill="#EA4335"
									d="M12 5.96c1.47 0 2.78.5 3.82 1.5l2.86-2.86C16.95 2.98 14.7 2 12 2a10 10 0 0 0-8.93 5.48l3.34 2.58C7.2 7.7 9.4 5.96 12 5.96z"
								/>
							</svg>
						</span>
					{/if}
					<span>{channel.label}</span>
				</button>
			{/each}
		</div>

		<p class="m-0 mt-auto pt-4 text-center text-12 leading-4 text-ink-2">
			{authCopy.legal.before}<a
				href={authCopy.legal.termsHref}
				class="font-medium text-blue-600 no-underline">{authCopy.legal.terms}</a
			>{authCopy.legal.middle}<a
				href={authCopy.legal.privacyHref}
				class="font-medium text-blue-600 no-underline">{authCopy.legal.privacy}</a
			>{authCopy.legal.after}
		</p>
	</div>
</div>
