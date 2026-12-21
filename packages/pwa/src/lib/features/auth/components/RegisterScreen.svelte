<script lang="ts">
	import { BasicCheckbox, BasicInput, Logo, NgIcon } from '#lib/components';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authRoutes } from '../routes';
	import { register } from '../store.svelte';

	let fullName = $state('');
	let phone = $state('');
	let password = $state('');
	let confirmPassword = $state('');
	let agreed = $state(true);
	let showPassword = $state(false);
	let notice = $state('');
	let errorMessage = $state('');
	let submitting = $state(false);

	function clearFeedback(): void {
		notice = '';
		errorMessage = '';
	}

	function phoneIdentifier(raw: string): string {
		let digits = raw.replace(/\D/g, '');
		if (digits.startsWith('84')) digits = `0${digits.slice(2)}`;
		else if (digits.length === 9) digits = `0${digits}`;
		return digits || raw.trim();
	}

	function handleSocial(provider: string): void {
		errorMessage = '';
		notice = `Đăng ký bằng ${provider} sẽ sớm được hỗ trợ.`;
	}

	async function submitRegister(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		clearFeedback();
		if (!fullName.trim()) {
			errorMessage = 'Vui lòng nhập họ và tên.';
			return;
		}
		const identifier = phoneIdentifier(phone);
		if (!/^0\d{9}$/.test(identifier)) {
			errorMessage = 'Số điện thoại chưa hợp lệ.';
			return;
		}
		if (password.length < 8) {
			errorMessage = 'Mật khẩu cần ít nhất 8 ký tự.';
			return;
		}
		if (password !== confirmPassword) {
			errorMessage = 'Mật khẩu xác nhận không khớp.';
			return;
		}
		if (!agreed) {
			errorMessage = 'Vui lòng đồng ý với Điều khoản sử dụng và Chính sách bảo mật.';
			return;
		}
		if (submitting) return;
		submitting = true;
		try {
			await register({
				displayName: fullName.trim(),
				loginIdentifier: identifier,
				password,
				provinceCode: '01',
				communeCode: '00004',
			});
			await goto(resolve(authRoutes.home), { replaceState: true });
		} catch (error) {
			errorMessage = apiErrorMessage(error);
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Đăng ký</title>
	<meta name="description" content="Tạo tài khoản NomoGreen AI." />
</svelte:head>

<div class="ng-frame ng-frame--flow">
	<svg
		width="100%"
		height="230"
		viewBox="0 0 390 230"
		preserveAspectRatio="xMidYMid slice"
		aria-hidden="true"
		style="position:absolute;left:0;top:0;"
	>
		<defs>
			<linearGradient id="ng-register-bg" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#E6F0E2" />
				<stop offset="1" stop-color="#F4F8F1" />
			</linearGradient>
		</defs>
		<rect width="390" height="230" fill="url(#ng-register-bg)" />
		<circle cx="318" cy="70" r="46" fill="#F5B82E" opacity="0.16" />
		<circle cx="318" cy="70" r="24" fill="#F5B82E" opacity="0.5" />
		<path d="M0 176 Q100 156 200 172 T390 168 L390 230 L0 230 Z" fill="#CFE5C6" opacity="0.8" />
		<path d="M0 196 Q120 184 230 194 T390 192 L390 230 L0 230 Z" fill="#B5D9A8" />
	</svg>

	<div style="position:absolute;left:0;right:0;top:38px;display:flex;justify-content:center;">
		<Logo width={160} />
	</div>

	<div style="position:absolute;left:24px;right:24px;top:108px;text-align:center;">
		<h1 style="margin:0;font-size:24px;font-weight:600;line-height:32px;">Tạo tài khoản mới</h1>
	</div>

	<form
		onsubmit={submitRegister}
		novalidate
		style="position:relative;margin:158px 16px 0;box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:18px 18px 16px;box-shadow:rgba(30,60,30,0.08) 0 4px 16px;"
	>
		<label for="ng-reg-name" class="ng-fl" style="display:block;">Họ và tên</label>
		<div class="ng-in ng-field">
			<BasicInput
				id="ng-reg-name"
				bind:value={fullName}
				autocomplete="name"
				placeholder="Nhập họ và tên"
				style="font-size:17px;"
				oninput={clearFeedback}
			/>
		</div>

		<label for="ng-reg-phone" class="ng-fl" style="display:block;margin-top:12px;"
			>Số điện thoại</label
		>
		<div class="ng-in ng-field" style="gap:10px;">
			<span
				aria-hidden="true"
				style="font-weight:500;color:rgb(31,42,31);padding-right:10px;border-right:1px solid rgb(225,234,217);"
				>+84</span
			>
			<BasicInput
				id="ng-reg-phone"
				bind:value={phone}
				type="tel"
				inputmode="tel"
				autocomplete="tel"
				placeholder="Nhập số điện thoại"
				style="flex:1;font-size:17px;"
				oninput={clearFeedback}
			/>
		</div>

		<label for="ng-reg-password" class="ng-fl" style="display:block;margin-top:12px;"
			>Mật khẩu</label
		>
		<div class="ng-in ng-field" style="justify-content:space-between;gap:8px;">
			<BasicInput
				id="ng-reg-password"
				bind:value={password}
				type={showPassword ? 'text' : 'password'}
				autocomplete="new-password"
				placeholder="Tối thiểu 8 ký tự"
				style="flex:1;font-size:17px;"
				oninput={clearFeedback}
			/>
			<button
				type="button"
				class="ng-btn"
				aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
				aria-pressed={showPassword}
				onclick={() => (showPassword = !showPassword)}
				style="display:flex;flex:none;"
			>
				<NgIcon name="eye" size={20} stroke="#4A5C47" />
			</button>
		</div>

		<label for="ng-reg-confirm" class="ng-fl" style="display:block;margin-top:12px;"
			>Xác nhận mật khẩu</label
		>
		<div class="ng-in ng-field">
			<BasicInput
				id="ng-reg-confirm"
				bind:value={confirmPassword}
				type="password"
				autocomplete="new-password"
				placeholder="Nhập lại mật khẩu"
				style="font-size:17px;"
				oninput={clearFeedback}
			/>
		</div>

		<div
			style="margin-top:14px;display:flex;align-items:flex-start;gap:10px;font-size:13px;line-height:1.45;color:rgb(74,92,71);"
		>
			<BasicCheckbox
				bind:checked={agreed}
				label="Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật"
				onchange={clearFeedback}
			/>
			<div>
				Tôi đồng ý với <b style="color:rgb(63,125,58);">Điều khoản sử dụng</b> và <b
					style="color:rgb(63,125,58);">Chính sách bảo mật</b
				>
			</div>
		</div>

		<button
			type="submit"
			class="ng-btn"
			disabled={submitting}
			style="margin-top:14px;width:100%;height:52px;box-sizing:border-box;border-radius:26px;background:rgb(63,125,58);color:rgb(255,255,255);display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:500;box-shadow:rgba(63,125,58,0.3) 0 6px 14px;"
		>
			{submitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
		</button>

		{#if errorMessage}
			<p
				role="alert"
				style="margin:10px 0 0;font-size:13px;line-height:1.45;color:rgb(180,35,24);"
			>
				{errorMessage}
			</p>
		{/if}

		<div
			style="margin-top:14px;display:flex;align-items:center;gap:12px;font-size:13px;color:rgb(138,154,134);"
		>
			<div style="flex:1;height:1px;background:rgb(225,234,217);"></div>hoặc đăng ký bằng<div
				style="flex:1;height:1px;background:rgb(225,234,217);"
			></div>
		</div>

		<div style="margin-top:12px;display:flex;flex-direction:column;gap:8px;">
			<button type="button" class="ng-btn ng-soc" onclick={() => handleSocial('Zalo')}>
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
			<button type="button" class="ng-btn ng-soc" onclick={() => handleSocial('Google')}>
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

		{#if notice}
			<div
				role="status"
				aria-live="polite"
				style="margin-top:12px;box-sizing:border-box;padding:10px 14px;border-radius:14px;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.12) 0 4px 12px;font-size:13px;line-height:1.45;color:rgb(74,92,71);text-align:center;"
			>
				{notice}
			</div>
		{/if}
	</form>

	<div style="margin:auto 24px 28px;padding-top:12px;box-sizing:border-box;text-align:center;">
		<div style="font-size:15px;color:rgb(74,92,71);">
			Đã có tài khoản?{' '}
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto(resolve(authRoutes.login))}
				style="font-size:15px;font-weight:600;color:rgb(63,125,58);">Đăng nhập</button
			>
		</div>
	</div>
</div>
