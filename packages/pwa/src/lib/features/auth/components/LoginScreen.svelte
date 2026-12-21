<script lang="ts">
	import { BasicInput, Logo } from '#lib/components';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authCopy } from '../constants';
	import { authRoutes } from '../routes';
	import { login } from '../store.svelte';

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
			await goto(resolve(authRoutes.home), { replaceState: true });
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

<div
	class="ng-frame ng-frame--flow"
	style="height:844px;min-height:100dvh;background:#FFFFFF;display:flex;flex-direction:column;"
>
	<svg
		aria-hidden="true"
		width="390"
		height="250"
		viewBox="0 0 390 250"
		preserveAspectRatio="xMidYMid slice"
		style="position:absolute;left:0;top:0;"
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
		width="390"
		height="150"
		viewBox="0 0 390 150"
		preserveAspectRatio="xMidYMid slice"
		style="position:absolute;left:0;top:100px;"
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

	<div style="position:absolute;left:0;right:0;top:66px;display:flex;justify-content:center;">
		<Logo width={180} />
	</div>
	<div
		style="position:absolute;left:0;right:0;top:135px;text-align:center;font-size:15px;color:#3F5560;"
	>
		Trợ lý AI cho nhà nông
	</div>

	<section
		style="position:relative;flex:1;margin-top:228px;box-sizing:border-box;background:#FFFFFF;border-radius:28px 28px 0 0;padding:26px 20px 0;display:flex;flex-direction:column;"
	>
		<h1 style="margin:0;font-size:26px;line-height:34px;font-weight:600;">Chào mừng bạn trở lại</h1>

		<form onsubmit={submitAccount} novalidate style="display:flex;flex-direction:column;">
			<label
				for="ng-login-phone"
				style="display:block;margin-top:20px;font-size:15px;font-weight:500;color:#10261A;"
				>Số điện thoại</label
			>
			<div
				class="ng-field"
				style="margin-top:8px;height:56px;border-radius:18px;border:1.5px solid #DCE6DF;background:#FFFFFF;display:flex;align-items:center;overflow:hidden;"
			>
				<span
					aria-hidden="true"
					style="height:100%;padding:0 12px 0 16px;display:flex;align-items:center;font-size:17px;font-weight:500;color:#10261A;border-right:1px solid #E4ECE6;"
					>+84</span
				>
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
				<span
					aria-hidden="true"
					style="width:40px;height:40px;margin-right:8px;border-radius:999px;background:#FFFFFF;box-shadow:inset 0 0 0 1.5px #DCEBE0;display:flex;align-items:center;justify-content:center;flex-shrink:0;"
				>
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

			<label
				for="ng-login-password"
				style="display:block;margin-top:16px;font-size:15px;font-weight:500;color:#10261A;"
				>Mật khẩu</label
			>
			<div
				class="ng-field"
				style="margin-top:8px;height:56px;border-radius:18px;border:1.5px solid #DCE6DF;background:#FFFFFF;display:flex;align-items:center;overflow:hidden;"
			>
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
					class="ng-btn"
					aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
					aria-pressed={showPassword}
					onclick={() => (showPassword = !showPassword)}
					style="width:40px;height:40px;margin-right:8px;border-radius:999px;background:#FFFFFF;box-shadow:inset 0 0 0 1.5px #DCEBE0;display:flex;align-items:center;justify-content:center;flex-shrink:0;"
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

			<div style="margin-top:10px;text-align:right;">
				<button
					type="button"
					class="ng-btn"
					onclick={handleForgotPassword}
					style="font-size:15px;font-weight:500;color:#1B7A34;text-decoration:none;"
					>Quên mật khẩu?</button
				>
			</div>

			<div style="margin-top:16px;">
				<button
					type="submit"
					class="ng-btn"
					disabled={submitting}
					style="width:100%;height:54px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
				>
					{submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
				</button>
			</div>

			<div
				style="margin:22px 0 14px;display:flex;align-items:center;gap:12px;color:#5F6F66;font-size:14px;"
			>
				<span style="flex:1;height:1px;background:#E4ECE6;"></span>hoặc<span
					style="flex:1;height:1px;background:#E4ECE6;"
				></span>
			</div>

			<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
				<button
					type="button"
					class="ng-btn"
					aria-label="Tiếp tục với Zalo"
					onclick={() => handleSocial('Zalo')}
					style="height:52px;border-radius:999px;background:#FFFFFF;color:#10261A;border:1px solid #DCE6DF;font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
				>
					<span
						aria-hidden="true"
						style="width:22px;height:22px;border-radius:6px;background:#0068FF;color:#FFFFFF;font-size:8px;font-weight:700;display:flex;align-items:center;justify-content:center;"
						>Zalo</span
					>Zalo
				</button>
				<button
					type="button"
					class="ng-btn"
					aria-label="Tiếp tục với Google"
					onclick={() => handleSocial('Google')}
					style="height:52px;border-radius:999px;background:#FFFFFF;color:#10261A;border:1px solid #DCE6DF;font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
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
				<p role="alert" style="margin:10px 0 0;font-size:13px;line-height:1.45;color:#B42318;">
					{errorMessage}
				</p>
			{/if}

			{#if notice}
				<div
					role="status"
					aria-live="polite"
					style="margin-top:10px;box-sizing:border-box;padding:10px 14px;border-radius:14px;background:#FFFFFF;box-shadow:rgba(30,60,30,0.12) 0 4px 12px;font-size:13px;line-height:1.45;color:#4A5C47;text-align:center;"
				>
					{notice}
				</div>
			{/if}
		</form>

		<p
			style="margin:auto 4px 0;padding:24px 0 30px;font-size:15px;text-align:center;color:#3F5560;"
		>
			Chưa có tài khoản?{' '}
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto(resolve(authRoutes.register))}
				style="font-size:15px;font-weight:600;color:#1B7A34;text-decoration:none;"
				>Đăng ký</button
			>
		</p>
	</section>
</div>
