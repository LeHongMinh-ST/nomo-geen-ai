<script lang="ts">
	import { BasicInput, Logo } from '#lib/components';
	import StatusEdge from '#lib/components/StatusEdge.svelte';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authCopy } from '../constants';
	import { authRoutes } from '../routes';
	import { hasPlanAccess, login } from '../store.svelte';

	let phone = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let notice = $state('');
	let errorMessage = $state('');
	let submitting = $state(false);

	function phoneIdentifier(raw: string): string {
		const trimmed = raw.trim();
		if (trimmed.includes('@')) return trimmed;
		let digits = trimmed.replace(/\D/g, '');
		if (digits.startsWith('84')) digits = `0${digits.slice(2)}`;
		else if (digits.length === 9) digits = `0${digits}`;
		return digits || trimmed;
	}

	function clearFeedback(): void {
		notice = '';
		errorMessage = '';
	}

	async function submitAccount(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		clearFeedback();
		if (!phone.trim()) {
			errorMessage = 'Vui lòng nhập số điện thoại.';
			return;
		}
		if (!password) {
			errorMessage = 'Vui lòng nhập mật khẩu.';
			return;
		}
		if (submitting) return;
		submitting = true;
		try {
			await login(phoneIdentifier(phone), password);
			await goto(resolve(hasPlanAccess() ? authRoutes.home : authRoutes.pending), {
				replaceState: true,
			});
		} catch (error) {
			errorMessage = apiErrorMessage(error);
		} finally {
			submitting = false;
		}
	}

	function handleForgotPassword(): void {
		errorMessage = '';
		notice = authCopy.feedback.forgotPending;
	}

	function handleSocial(provider: string): void {
		errorMessage = '';
		notice = `Đăng nhập bằng ${provider} sẽ sớm được hỗ trợ.`;
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Đăng nhập</title>
	<meta name="description" content={authCopy.metaDescription} />
</svelte:head>

<div class="ng-frame login-screen">
	<StatusEdge color="#EEF7FC" />
	<div class="login-hero">
		<svg
			aria-hidden="true"
			class="login-sky"
			width="390"
			height="250"
			viewBox="0 0 390 250"
			preserveAspectRatio="xMidYMid slice"
		>
			<defs>
				<linearGradient id="ng-login-sky" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stop-color="#EEF7FC" />
					<stop offset="1" stop-color="#D3ECF8" />
				</linearGradient>
			</defs>
			<rect width="390" height="250" fill="url(#ng-login-sky)" />
			<circle cx="330" cy="78" r="34" fill="#FFF8DC" opacity="0.6" />
			<circle cx="330" cy="78" r="22" fill="#FFEFB8" />
			<g fill="#FFFFFF">
				<ellipse cx="62" cy="40" rx="50" ry="13" />
				<ellipse cx="88" cy="31" rx="26" ry="13" />
				<ellipse cx="318" cy="30" rx="54" ry="12" />
				<ellipse cx="342" cy="22" rx="26" ry="12" />
			</g>
		</svg>

		<svg
			aria-hidden="true"
			class="login-hills"
			width="390"
			height="150"
			viewBox="0 0 390 150"
			preserveAspectRatio="xMidYMid slice"
		>
			<path
				d="M0 52 C50 30 95 26 140 40 C185 20 240 14 290 32 C330 22 365 24 390 30 V150 H0Z"
				fill="#CFE6D8"
			/>
			<path
				d="M0 74 C70 52 140 56 210 70 C270 58 330 52 390 62 V150 H0Z"
				fill="#B5D98E"
			/>
			<g>
				<rect x="50.5" y="58" width="3" height="12" fill="#8C6A3E" />
				<circle cx="52" cy="54" r="9" fill="#3F8F3A" />
				<rect x="68.5" y="58" width="3" height="9" fill="#8C6A3E" />
				<circle cx="70" cy="55" r="7" fill="#5FAF4E" />
				<rect x="302.5" y="52" width="3" height="12" fill="#8C6A3E" />
				<circle cx="304" cy="48" r="9" fill="#3F8F3A" />
				<rect x="320.5" y="53" width="3" height="9" fill="#8C6A3E" />
				<circle cx="322" cy="50" r="7" fill="#5FAF4E" />
			</g>
			<path d="M0 96 C90 84 200 86 390 92 V150 H0Z" fill="#D3E5A8" />
			<path
				d="M0 106 C100 96 220 98 390 103 M0 116 C110 107 230 109 390 114"
				fill="none"
				stroke="#BCD48A"
				stroke-width="2"
			/>
			<path
				d="M0 118 C40 110 80 112 120 117 C170 109 220 110 270 116 C320 110 360 111 390 114 V150 H0Z"
				fill="#7DBB48"
			/>
		</svg>

		<div class="login-brand">
			<Logo width={180} />
			<div class="login-tagline">Trợ lý AI cho nhà nông</div>
		</div>
	</div>

	<section class="login-panel">
		<h1 class="login-title">Chào mừng bạn trở lại</h1>

		<form onsubmit={submitAccount} novalidate class="login-form">
			<label for="ng-login-phone" class="login-label">Số điện thoại</label>
			<div class="ng-field login-field">
				<span class="login-prefix" aria-hidden="true">+84</span>
				<BasicInput
					id="ng-login-phone"
					bind:value={phone}
					type="tel"
					inputmode="tel"
					autocomplete="tel"
					placeholder="Nhập số điện thoại"
					style="flex:1;padding:0 14px;font-size:17px;"
					oninput={clearFeedback}
				/>
				<span class="login-eye" aria-hidden="true">
					<svg
						aria-hidden="true"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#1B7A34"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path
							d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M19 11a7 7 0 0 1-14 0 M12 18v3"
						/>
					</svg>
				</span>
			</div>

			<label for="ng-login-password" class="login-label">Mật khẩu</label>
			<div class="ng-field login-field">
				<BasicInput
					id="ng-login-password"
					bind:value={password}
					type={showPassword ? 'text' : 'password'}
					autocomplete="current-password"
					placeholder="Nhập mật khẩu"
					style="flex:1;padding:0 14px;font-size:17px;"
					oninput={clearFeedback}
				/>
				<button
					type="button"
					class="ng-btn login-eye"
					aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
					aria-pressed={showPassword}
					onclick={() => (showPassword = !showPassword)}
				>
					<svg
						aria-hidden="true"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#1B7A34"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path
							d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"
						/>
					</svg>
				</button>
			</div>

			<div class="login-forgot">
				<button type="button" class="ng-btn login-link" onclick={handleForgotPassword}
					>Quên mật khẩu?</button
				>
			</div>

			<div class="login-submit-row">
				<button type="submit" class="ng-btn login-submit" disabled={submitting}>
					{submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
				</button>
			</div>

			<div class="login-divider">
				<span class="login-divider-line"></span>hoặc<span class="login-divider-line"></span>
			</div>

			<div class="login-social">
				<button
					type="button"
					class="ng-btn login-social-btn"
					aria-label="Tiếp tục với Zalo"
					onclick={() => handleSocial('Zalo')}
				>
					<span class="login-zalo" aria-hidden="true">Zalo</span>Zalo
				</button>
				<button
					type="button"
					class="ng-btn login-social-btn"
					aria-label="Tiếp tục với Google"
					onclick={() => handleSocial('Google')}
				>
					<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
						<path
							d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"
							fill="#4285F4"
						/>
						<path
							d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"
							fill="#34A853"
						/>
						<path
							d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z"
							fill="#FBBC05"
						/>
						<path
							d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.8 9.4 6 12 6z"
							fill="#EA4335"
						/>
					</svg>Google
				</button>
			</div>

			{#if errorMessage}
				<p role="alert" class="login-error">{errorMessage}</p>
			{/if}

			{#if notice}
				<div role="status" aria-live="polite" class="login-notice">{notice}</div>
			{/if}
		</form>

		<p class="login-register">
			Chưa có tài khoản?{' '}
			<button
				type="button"
				class="ng-btn login-link login-link--strong"
				onclick={() => void goto(resolve(authRoutes.register))}>Đăng ký</button
			>
		</p>
	</section>
</div>

<style>
	.login-screen {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		min-height: 0;
		overflow: hidden;
		background: #ffffff;
	}

	.login-hero {
		position: relative;
		flex: none;
		height: clamp(168px, 29.6dvh, 250px);
		overflow: hidden;
	}

	.login-sky {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.login-hills {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		width: 100%;
		height: 60%;
	}

	.login-brand {
		position: relative;
		z-index: 1;
		box-sizing: border-box;
		height: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: clamp(4px, 1dvh, 8px);
		padding-bottom: clamp(8px, 2.4dvh, 20px);
	}

	.login-tagline {
		font-size: 15px;
		line-height: 22px;
		color: #3f5560;
	}

	.login-panel {
		position: relative;
		z-index: 1;
		flex: 1 1 auto;
		min-height: 0;
		box-sizing: border-box;
		margin-top: -22px;
		padding: clamp(16px, 3.1dvh, 26px) 20px 0;
		border-radius: 28px 28px 0 0;
		background: #ffffff;
		display: flex;
		flex-direction: column;
	}

	.login-title {
		margin: 0;
		font-size: clamp(22px, 3.1dvh, 26px);
		line-height: 1.3;
		font-weight: 600;
	}

	.login-form {
		display: flex;
		flex-direction: column;
	}

	.login-label {
		display: block;
		margin-top: clamp(8px, 1.66dvh, 14px);
		font-size: 15px;
		font-weight: 500;
		line-height: 20px;
		color: #10261a;
	}

	.login-field {
		margin-top: clamp(4px, 0.95dvh, 8px);
		height: clamp(44px, 6.4dvh, 54px);
		box-sizing: border-box;
		border-radius: 18px;
		border: 1.5px solid #dce6df;
		background: #ffffff;
		display: flex;
		align-items: center;
		overflow: hidden;
	}

	.login-prefix {
		height: 100%;
		padding: 0 12px 0 16px;
		display: flex;
		align-items: center;
		font-size: 17px;
		font-weight: 500;
		color: #10261a;
		border-right: 1px solid #e4ece6;
	}

	.login-eye {
		width: 40px;
		height: 40px;
		margin-right: 8px;
		border-radius: 999px;
		background: #ffffff;
		box-shadow: inset 0 0 0 1.5px #dcebe0;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.login-forgot {
		margin-top: clamp(4px, 0.95dvh, 8px);
		text-align: right;
	}

	.login-link {
		font-size: 15px;
		font-weight: 500;
		color: #1b7a34;
		text-decoration: none;
	}

	.login-link--strong {
		font-weight: 600;
	}

	.login-submit-row {
		margin-top: clamp(10px, 1.66dvh, 14px);
	}

	.login-submit {
		width: 100%;
		height: clamp(44px, 6.2dvh, 52px);
		box-sizing: border-box;
		border-radius: 999px;
		background: #1e8b3c;
		color: #ffffff;
		font-size: 17px;
		font-weight: 500;
		box-shadow: 0 4px 12px rgba(30, 139, 60, 0.28);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}

	.login-divider {
		margin: clamp(10px, 1.9dvh, 16px) 0 clamp(8px, 1.2dvh, 10px);
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 14px;
		color: #5f6f66;
	}

	.login-divider-line {
		flex: 1;
		height: 1px;
		background: #e4ece6;
	}

	.login-social {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}

	.login-social-btn {
		height: clamp(44px, 5.9dvh, 50px);
		box-sizing: border-box;
		border-radius: 999px;
		background: #ffffff;
		color: #10261a;
		border: 1px solid #dce6df;
		font-size: 17px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}

	.login-zalo {
		width: 22px;
		height: 22px;
		border-radius: 6px;
		background: #0068ff;
		color: #ffffff;
		font-size: 8px;
		font-weight: 700;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.login-error {
		margin: clamp(6px, 1.2dvh, 10px) 0 0;
		font-size: 13px;
		line-height: 1.45;
		color: #b42318;
	}

	.login-notice {
		margin-top: clamp(6px, 1.2dvh, 10px);
		box-sizing: border-box;
		padding: clamp(6px, 1dvh, 10px) 14px;
		border-radius: 14px;
		background: #ffffff;
		box-shadow: rgba(30, 60, 30, 0.12) 0 4px 12px;
		font-size: 13px;
		line-height: 1.45;
		color: #4a5c47;
		text-align: center;
	}

	.login-register {
		margin: auto 4px 0;
		padding: clamp(10px, 2.1dvh, 18px) 0
			max(clamp(12px, 2.8dvh, 24px), env(safe-area-inset-bottom, 0px));
		font-size: 15px;
		text-align: center;
		color: #3f5560;
	}

	@media (max-height: 700px) {
		.login-hero {
			height: clamp(144px, 24dvh, 176px);
		}
	}

	@media (max-height: 600px) {
		.login-title {
			font-size: 20px;
		}

		.login-label {
			margin-top: 6px;
		}

		.login-divider {
			margin: 8px 0 6px;
		}

		.login-notice {
			padding: 5px 12px;
		}

		.login-register {
			padding-top: 6px;
		}
	}
</style>
