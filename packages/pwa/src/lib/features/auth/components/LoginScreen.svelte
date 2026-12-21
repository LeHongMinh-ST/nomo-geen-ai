<script lang="ts">
	import { BasicInput, Logo, NgIcon } from '#lib/components';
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

<div class="ng-frame ng-frame--flow">
	<svg
		width="100%"
		height="260"
		viewBox="0 0 390 260"
		preserveAspectRatio="xMidYMid slice"
		aria-hidden="true"
		style="position:absolute;left:0;top:0;"
	>
		<defs>
			<linearGradient id="ng-login-bg" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#E6F0E2" />
				<stop offset="1" stop-color="#F4F8F1" />
			</linearGradient>
		</defs>
		<rect width="390" height="260" fill="url(#ng-login-bg)" />
		<circle cx="318" cy="84" r="54" fill="#F5B82E" opacity="0.16" />
		<circle cx="318" cy="84" r="28" fill="#F5B82E" opacity="0.5" />
		<path d="M0 200 Q100 176 200 196 T390 192 L390 260 L0 260 Z" fill="#CFE5C6" opacity="0.8" />
		<path d="M0 224 Q120 210 230 222 T390 220 L390 260 L0 260 Z" fill="#B5D9A8" />
	</svg>

	<div style="position:absolute;left:0;right:0;top:64px;display:flex;justify-content:center;">
		<Logo width={180} />
	</div>

	<div style="position:absolute;left:24px;right:24px;top:140px;text-align:center;">
		<h1 style="margin:0;font-size:24px;font-weight:600;line-height:32px;">Chào mừng bạn trở lại</h1>
	</div>

	<form
		onsubmit={submitAccount}
		novalidate
		style="position:relative;margin:200px 16px 0;box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:20px 18px 18px;box-shadow:rgba(30,60,30,0.08) 0 4px 16px;"
	>
		<label
			for="ng-login-phone"
			style="display:block;font-size:15px;font-weight:600;color:rgb(74,92,71);">Số điện thoại</label
		>
		<div
			class="ng-field"
			style="margin-top:8px;display:flex;align-items:center;height:56px;box-sizing:border-box;border:1.5px solid rgb(207,224,200);border-radius:16px;background:rgb(255,255,255);padding:0 14px;gap:10px;"
		>
			<span
				style="font-size:17px;font-weight:500;color:rgb(31,42,31);padding-right:10px;border-right:1px solid rgb(225,234,217);"
				>+84</span
			>
			<BasicInput
				id="ng-login-phone"
				bind:value={phone}
				type="tel"
				inputmode="tel"
				autocomplete="tel"
				placeholder="Nhập số điện thoại"
				style="flex:1;font-size:17px;"
				oninput={clearFeedback}
			/>
			<span
				aria-hidden="true"
				style="width:38px;height:38px;border-radius:50%;background:rgb(238,247,232);display:flex;align-items:center;justify-content:center;flex:none;"
			>
				<NgIcon name="mic" size={20} stroke="#3F7D3A" />
			</span>
		</div>

		<label
			for="ng-login-password"
			style="display:block;margin-top:14px;font-size:15px;font-weight:600;color:rgb(74,92,71);"
			>Mật khẩu</label
		>
		<div
			class="ng-field"
			style="margin-top:8px;display:flex;align-items:center;height:56px;box-sizing:border-box;border:1.5px solid rgb(207,224,200);border-radius:16px;background:rgb(255,255,255);padding:0 14px;gap:10px;"
		>
			<BasicInput
				id="ng-login-password"
				bind:value={password}
				type={showPassword ? 'text' : 'password'}
				autocomplete="current-password"
				placeholder="Nhập mật khẩu"
				style="flex:1;font-size:17px;letter-spacing:2px;"
				oninput={clearFeedback}
			/>
			<button
				type="button"
				class="ng-btn"
				aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
				aria-pressed={showPassword}
				onclick={() => (showPassword = !showPassword)}
				style="display:flex;align-items:center;justify-content:center;flex:none;"
			>
				<NgIcon name="eye" size={22} stroke="#4A5C47" />
			</button>
		</div>
		<div
			style="margin-top:8px;text-align:right;font-size:13px;font-weight:500;color:rgb(63,125,58);"
		>
			<button
				type="button"
				class="ng-btn"
				onclick={handleForgotPassword}
				style="font-size:13px;font-weight:500;color:inherit;">Quên mật khẩu?</button
			>
		</div>

		<button
			type="submit"
			class="ng-btn"
			disabled={submitting}
			style="margin-top:14px;width:100%;height:56px;box-sizing:border-box;border-radius:28px;background:rgb(63,125,58);color:rgb(255,255,255);display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:500;box-shadow:rgba(63,125,58,0.3) 0 6px 14px;"
		>
			{submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
		</button>

		<div
			style="margin-top:14px;display:flex;align-items:center;gap:12px;font-size:13px;color:rgb(138,154,134);"
		>
			<div style="flex:1;height:1px;background:rgb(225,234,217);"></div>hoặc<div
				style="flex:1;height:1px;background:rgb(225,234,217);"
			></div>
		</div>

		<div style="margin-top:14px;display:flex;flex-direction:column;gap:10px;">
			<button
				type="button"
				class="ng-btn"
				onclick={() => handleSocial('Zalo')}
				style="height:52px;box-sizing:border-box;border:1.5px solid rgb(207,224,200);border-radius:26px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:17px;font-weight:500;color:rgb(31,42,31);"
			>
				<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
					<rect width="22" height="22" rx="6" fill="#0068FF" />
					<text
						x="11"
						y="15"
						text-anchor="middle"
						font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif"
						font-size="9"
						font-weight="800"
						fill="#FFFFFF">Zalo</text
					>
				</svg>
				Tiếp tục với Zalo
			</button>
			<button
				type="button"
				class="ng-btn"
				onclick={() => handleSocial('Google')}
				style="height:52px;box-sizing:border-box;border:1.5px solid rgb(207,224,200);border-radius:26px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:17px;font-weight:500;color:rgb(31,42,31);"
			>
				<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"
						fill="#4285F4"
					></path>
					<path
						d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"
						fill="#34A853"
					></path>
					<path d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3.1a10 10 0 0 0 0 9z" fill="#FBBC05"></path>
					<path
						d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6z"
						fill="#EA4335"
					></path>
				</svg>
				Tiếp tục với Google
			</button>
		</div>

		{#if errorMessage}
			<p
				role="alert"
				style="margin:10px 0 0;font-size:13px;line-height:1.45;color:rgb(180,35,24);"
			>
				{errorMessage}
			</p>
		{/if}

		{#if notice}
			<div
				role="status"
				aria-live="polite"
				style="margin-top:10px;box-sizing:border-box;padding:10px 14px;border-radius:14px;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.12) 0 4px 12px;font-size:13px;line-height:1.45;color:rgb(74,92,71);text-align:center;"
			>
				{notice}
			</div>
		{/if}
	</form>

	<div style="margin:auto 24px 44px;padding-top:12px;box-sizing:border-box;text-align:center;">
		<div style="font-size:15px;color:rgb(74,92,71);">
			Chưa có tài khoản?{' '}
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto(resolve(authRoutes.register))}
				style="font-size:15px;font-weight:600;color:rgb(63,125,58);">Đăng ký</button
			>
		</div>
		<div style="margin-top:10px;font-size:13px;line-height:1.5;color:rgb(122,138,118);">
			Tiếp tục nghĩa là bạn đồng ý với Điều khoản sử dụng và Chính sách bảo mật.
		</div>
	</div>
</div>
