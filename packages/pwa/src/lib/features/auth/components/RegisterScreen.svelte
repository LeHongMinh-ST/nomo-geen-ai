<script lang="ts">
	import { BasicCheckbox, BasicInput, Logo } from '#lib/components';
	import StatusEdge from '#lib/components/StatusEdge.svelte';
	import { apiErrorMessage } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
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
			// New accounts wait on the activation screen until an admin assigns a plan.
			await goto(resolve(authRoutes.pending), { replaceState: true });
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

<div
	class="ng-frame ng-frame--flow"
	style="min-height:100dvh;background:#FFFFFF;display:flex;flex-direction:column;"
>
	<StatusEdge color="#EEF7FC" />
	<svg
		aria-hidden="true"
		width="100%"
		height="250"
		viewBox="0 0 390 250"
		preserveAspectRatio="xMidYMid slice"
		style="position:absolute;left:0;top:0;"
	>
		<defs>
			<linearGradient id="ng-register-sky" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#EEF7FC" />
				<stop offset="1" stop-color="#D3ECF8" />
			</linearGradient>
		</defs>
		<rect width="390" height="250" fill="url(#ng-register-sky)" />
		<circle cx="336" cy="52" r="26" fill="#FFF8DC" opacity="0.6" />
		<circle cx="336" cy="52" r="16" fill="#FFEFB8" />
		<g fill="#FFFFFF">
			<ellipse cx="62" cy="40" rx="50" ry="13" />
			<ellipse cx="88" cy="31" rx="26" ry="13" />
			<ellipse cx="318" cy="30" rx="54" ry="12" />
			<ellipse cx="342" cy="22" rx="26" ry="12" />
		</g>
	</svg>

	<svg
		aria-hidden="true"
		width="100%"
		height="150"
		viewBox="0 0 390 150"
		preserveAspectRatio="xMidYMid slice"
		style="position:absolute;left:0;top:30px;"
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

	<button
		type="button"
		class="ng-btn"
		aria-label="Quay lại"
		onclick={() => goBack(resolve(authRoutes.login))}
		style="position:absolute;left:12px;top:48px;width:44px;height:44px;border-radius:999px;background:#FFFFFF;display:flex;align-items:center;justify-content:center;z-index:2;"
	>
		<svg
			aria-hidden="true"
			width="22"
			height="22"
			viewBox="0 0 24 24"
			fill="none"
			stroke="#10261A"
			stroke-width="1.85"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M15 18l-6-6 6-6" />
		</svg>
	</button>

	<div style="position:absolute;left:0;right:0;top:56px;display:flex;justify-content:center;">
		<Logo width={160} />
	</div>

	<section
		style="position:relative;flex:1;margin-top:150px;box-sizing:border-box;background:#FFFFFF;border-radius:28px 28px 0 0;padding:24px 20px 0;display:flex;flex-direction:column;"
	>
		<h1 style="margin:0;font-size:26px;line-height:34px;font-weight:600;">Tạo tài khoản mới</h1>

		<form onsubmit={submitRegister} novalidate style="display:flex;flex-direction:column;">
			<label
				for="ng-reg-name"
				style="display:block;margin-top:14px;font-size:15px;font-weight:500;color:#10261A;"
				>Họ và tên</label
			>
			<div
				class="ng-in ng-field"
				style="margin-top:8px;height:56px;border-radius:18px;border:1.5px solid #DCE6DF;padding:0;overflow:hidden;"
			>
				<BasicInput
					id="ng-reg-name"
					bind:value={fullName}
					autocomplete="name"
					placeholder="Nhập họ và tên"
					style="flex:1;padding:0 14px;font-size:17px;"
					oninput={clearFeedback}
				/>
			</div>

			<label
				for="ng-reg-phone"
				style="display:block;margin-top:12px;font-size:15px;font-weight:500;color:#10261A;"
				>Số điện thoại</label
			>
			<div
				class="ng-in ng-field"
				style="margin-top:8px;height:56px;border-radius:18px;border:1.5px solid #DCE6DF;padding:0;overflow:hidden;"
			>
				<span
					aria-hidden="true"
					style="height:100%;padding:0 12px 0 16px;display:flex;align-items:center;font-size:17px;font-weight:500;color:#10261A;border-right:1px solid #E4ECE6;"
					>+84</span
				>
				<BasicInput
					id="ng-reg-phone"
					bind:value={phone}
					type="tel"
					inputmode="tel"
					autocomplete="tel"
					placeholder="Nhập số điện thoại"
					style="flex:1;padding:0 14px;font-size:17px;"
					oninput={clearFeedback}
				/>
			</div>

			<label
				for="ng-reg-password"
				style="display:block;margin-top:12px;font-size:15px;font-weight:500;color:#10261A;"
				>Mật khẩu</label
			>
			<div
				class="ng-in ng-field"
				style="margin-top:8px;height:56px;border-radius:18px;border:1.5px solid #DCE6DF;padding:0;overflow:hidden;"
			>
				<BasicInput
					id="ng-reg-password"
					bind:value={password}
					type={showPassword ? 'text' : 'password'}
					autocomplete="new-password"
					placeholder="Tối thiểu 8 ký tự"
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

			<label
				for="ng-reg-confirm"
				style="display:block;margin-top:12px;font-size:15px;font-weight:500;color:#10261A;"
				>Xác nhận mật khẩu</label
			>
			<div
				class="ng-in ng-field"
				style="margin-top:8px;height:56px;border-radius:18px;border:1.5px solid #DCE6DF;padding:0;overflow:hidden;"
			>
				<BasicInput
					id="ng-reg-confirm"
					bind:value={confirmPassword}
					type="password"
					autocomplete="new-password"
					placeholder="Nhập lại mật khẩu"
					style="flex:1;padding:0 14px;font-size:17px;"
					oninput={clearFeedback}
				/>
			</div>

			<div
				style="margin-top:14px;display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:20px;color:#3F5560;"
			>
				<BasicCheckbox
					bind:checked={agreed}
					label="Tôi đồng ý với Điều khoản sử dụng và Chính sách bảo mật"
					size={22}
					onchange={clearFeedback}
				/>
				<span
					>Tôi đồng ý với <b style="color:#1B7A34;font-weight:600;">Điều khoản sử dụng</b> và <b
							style="color:#1B7A34;font-weight:600;">Chính sách bảo mật</b
						></span
				>
			</div>

			<div style="margin-top:16px;">
				<button
					type="submit"
					class="ng-btn"
					disabled={submitting}
					style="width:100%;height:54px;border-radius:999px;background:#1E8B3C;color:#FFFFFF;font-weight:500;box-shadow:0 4px 12px rgba(30,139,60,0.28);font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
				>
					{submitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
				</button>
			</div>

			{#if errorMessage}
				<p role="alert" style="margin:10px 0 0;font-size:13px;line-height:1.45;color:#B42318;">
					{errorMessage}
				</p>
			{/if}

			<div style="margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px;">
				<button
					type="button"
					class="ng-btn"
					aria-label="Tiếp tục với Zalo"
					onclick={() => handleSocial('Zalo')}
					style="height:50px;border-radius:999px;background:#FFFFFF;color:#10261A;border:1px solid #DCE6DF;font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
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
					style="height:50px;border-radius:999px;background:#FFFFFF;color:#10261A;border:1px solid #DCE6DF;font-size:17px;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;"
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

			{#if notice}
				<div
					role="status"
					aria-live="polite"
					style="margin-top:12px;box-sizing:border-box;padding:10px 14px;border-radius:14px;background:#FFFFFF;box-shadow:rgba(30,60,30,0.12) 0 4px 12px;font-size:13px;line-height:1.45;color:#4A5C47;text-align:center;"
				>
					{notice}
				</div>
			{/if}
		</form>

		<p style="margin:16px 0 0;padding-bottom:24px;font-size:15px;text-align:center;color:#3F5560;">
			Đã có tài khoản?{' '}
			<button
				type="button"
				class="ng-btn"
				onclick={() => void goto(resolve(authRoutes.login))}
				style="font-size:15px;font-weight:600;color:#1B7A34;text-decoration:none;"
				>Đăng nhập</button
			>
		</p>
	</section>
</div>
