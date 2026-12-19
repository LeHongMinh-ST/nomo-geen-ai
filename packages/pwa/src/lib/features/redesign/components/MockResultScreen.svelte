<script lang="ts">
	import { MockInput } from '#lib/components';
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';
	import NgIcon from './NgIcon.svelte';

	let speaking = $state(true);
	let saved = $state(false);
	let followUp = $state('');

	function saveResult(): void {
		saved = true;
	}

	function submitFollowUp(event: SubmitEvent): void {
		event.preventDefault();
		const question = followUp.trim();
		const base = question ? `/voice?q=${encodeURIComponent(question)}&stage=answer` : '/voice';
		void goto(base);
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Kết quả quét</title>
</svelte:head>

<div class:ng-paused={!speaking} class="ng-frame" style="background:rgb(245,248,241);">
	<div
		style="position:absolute;left:0;right:0;top:0;height:330px;border-radius:0 0 28px 28px;overflow:hidden;background:rgb(238,247,232);"
	>
		<svg
			width="100%"
			height="100%"
			viewBox="0 0 390 330"
			preserveAspectRatio="xMidYMid slice"
			aria-label="Ảnh lá vừa chụp, có đốm vàng"
			role="img"
		>
			<image
				href={asset('mock/scan-crop.jpg')}
				x="0"
				y="0"
				width="390"
				height="330"
				preserveAspectRatio="xMidYMid slice"
			/>
		</svg>
	</div>
	<div
		style="position:absolute;left:0;right:0;top:0;height:120px;background:linear-gradient(rgba(0,0,0,0.35),rgba(0,0,0,0));"
	>
	</div>

	<button
		type="button"
		class="ng-btn"
		onclick={() => void goto('/home')}
		style="position:absolute;left:16px;top:52px;height:44px;box-sizing:border-box;padding:0 16px 0 12px;border-radius:22px;background:rgba(255,255,255,0.94);display:flex;align-items:center;gap:6px;font-size:15px;font-weight:700;color:rgb(31,42,31);box-shadow:rgba(0,0,0,0.12) 0 4px 12px;white-space:nowrap;"
	>
		<NgIcon name="home" size={20} stroke="#3F7D3A" strokeWidth={2.2} />
		Trang chủ
	</button>
	<button
		type="button"
		class="ng-btn"
		onclick={() => void goto('/profile')}
		style="position:absolute;right:16px;top:52px;height:44px;box-sizing:border-box;padding:0 12px 0 16px;border-radius:22px;background:rgba(255,255,255,0.94);display:flex;align-items:center;gap:6px;font-size:15px;font-weight:700;color:rgb(31,42,31);box-shadow:rgba(0,0,0,0.12) 0 4px 12px;white-space:nowrap;"
	>
		Hồ sơ vườn
		<NgIcon name="chevron-right" size={18} stroke="#3F7D3A" strokeWidth={2.2} />
	</button>

	<div
		style="position:absolute;left:50%;transform:translateX(-50%);top:298px;height:48px;box-sizing:border-box;padding:0 8px;border-radius:24px;background:rgb(255,255,255);box-shadow:rgba(30,60,30,0.14) 0 8px 24px;display:flex;align-items:center;gap:10px;white-space:nowrap;"
	>
		<div style="position:relative;width:30px;height:30px;flex:0 0 auto;">
			<div
				class="ng-ring"
				style="position:absolute;inset:0;border-radius:50%;background:rgba(63,125,58,0.35);"
			></div>
			<div
				style="position:absolute;inset:7px;border-radius:50%;background:linear-gradient(135deg,rgb(124,196,122),rgb(63,125,58));"
			></div>
		</div>
		<div style="font-size:14px;font-weight:600;color:rgb(51,67,47);">AI đang nói</div>
		<svg width="28" height="14" viewBox="0 0 28 14" aria-hidden="true">
			<rect class="ng-bar" x="0" y="3" width="3" height="8" rx="1.5" fill="#3F7D3A" opacity="0.85"
			></rect>
			<rect class="ng-bar" x="6" y="1" width="3" height="12" rx="1.5" fill="#3F7D3A" opacity="0.85"
			></rect>
			<rect
				class="ng-bar"
				x="12"
				y="0"
				width="3"
				height="14"
				rx="1.5"
				fill="#3F7D3A"
				opacity="0.85"
			></rect>
			<rect
				class="ng-bar"
				x="18"
				y="2"
				width="3"
				height="10"
				rx="1.5"
				fill="#3F7D3A"
				opacity="0.85"
			></rect>
			<rect
				class="ng-bar"
				x="24"
				y="4"
				width="3"
				height="6"
				rx="1.5"
				fill="#3F7D3A"
				opacity="0.85"
			></rect>
		</svg>
		<button
			type="button"
			class="ng-btn"
			aria-label={speaking ? 'Tạm dừng đọc' : 'Tiếp tục đọc'}
			aria-pressed={!speaking}
			onclick={() => (speaking = !speaking)}
			style="width:32px;height:32px;box-sizing:border-box;border-radius:50%;background:rgb(238,247,232);display:flex;align-items:center;justify-content:center;flex:none;"
		>
			{#if speaking}
				<NgIcon name="pause" size={12} fill="#3F7D3A" />
			{:else}
				<NgIcon name="play" size={12} fill="#3F7D3A" />
			{/if}
		</button>
	</div>

	<div
		class="ng-hide-scroll"
		style="position:absolute;left:0;right:0;top:366px;height:330px;box-sizing:border-box;padding:0 20px;overflow-y:auto;"
	>
		<h1 style="margin:0;font-size:22px;font-weight:800;line-height:1.25;color:#1f2a1f;">
			Đốm vàng lá (nghi do nấm)
		</h1>

		<div style="margin-top:14px;font-size:18px;font-weight:800;">Cách xử lý ngay</div>
		<div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">
			<div
				style="display:flex;gap:12px;align-items:flex-start;background:rgb(238,247,232);border-radius:14px;padding:8px 10px;"
			>
				<div
					style="flex:0 0 auto;width:26px;height:26px;border-radius:50%;background:rgb(63,125,58);color:rgb(255,255,255);font-size:15px;font-weight:800;display:flex;align-items:center;justify-content:center;"
				>
					1
				</div>
				<div style="font-size:15px;line-height:1.45;font-weight:600;">
					Cắt bỏ lá bị đốm nặng, đem tiêu huỷ xa luống.
				</div>
			</div>
			<div style="display:flex;gap:12px;align-items:flex-start;padding:8px 10px;">
				<div
					style="flex:0 0 auto;width:26px;height:26px;border-radius:50%;background:rgb(228,241,220);color:rgb(63,125,58);font-size:15px;font-weight:800;display:flex;align-items:center;justify-content:center;"
				>
					2
				</div>
				<div style="font-size:15px;line-height:1.45;">
					Phun thuốc gốc đồng theo nhãn bao bì, cách 7 ngày.
				</div>
			</div>
			<div style="display:flex;gap:12px;align-items:flex-start;padding:8px 10px;">
				<div
					style="flex:0 0 auto;width:26px;height:26px;border-radius:50%;background:rgb(228,241,220);color:rgb(63,125,58);font-size:15px;font-weight:800;display:flex;align-items:center;justify-content:center;"
				>
					3
				</div>
				<div style="font-size:15px;line-height:1.45;">
					Tưới gốc, tránh tưới lên lá, giữ luống thông thoáng.
				</div>
			</div>
		</div>

		<div style="margin-top:14px;display:flex;gap:10px;align-items:flex-start;">
			<div
				style="flex:0 0 auto;width:28px;height:28px;border-radius:50%;background:rgb(255,255,255);border:1px solid rgb(220,232,212);display:flex;align-items:center;justify-content:center;"
			>
				<NgIcon name="sparkle" size={14} stroke="#3F7D3A" strokeWidth={2.4} />
			</div>
			<div
				style="background:rgb(255,255,255);border:1px solid rgb(227,235,221);border-radius:18px;padding:10px 14px;font-size:15px;line-height:1.45;"
			>
				{#if saved}
					Đã lưu kết quả vào Hồ sơ vườn.
				{:else}
					Lưu kết quả này vào Hồ sơ vườn? Nói <b>“có”</b> để tự lưu.<button
						type="button"
						class="ng-btn"
						onclick={saveResult}
						style="display:inline-block;margin-top:8px;height:32px;box-sizing:border-box;padding:0 14px;border-radius:16px;background:rgb(63,125,58);color:rgb(255,255,255);line-height:32px;font-size:14px;font-weight:700;"
						>Lưu ngay</button
					>
				{/if}
			</div>
		</div>

		<div style="margin-top:12px;font-size:14px;line-height:1.45;color:rgb(74,92,71);">
			Kết quả do AI gợi ý từ ảnh. Nếu lan nhanh, hỏi cán bộ kỹ thuật để xác nhận.
		</div>
	</div>

	<div
		class="ng-hide-scroll"
		style="position:absolute;left:0;right:0;top:706px;height:36px;display:flex;gap:8px;padding:0 20px;overflow-x:auto;box-sizing:border-box;"
	>
		<button
			type="button"
			class="ng-btn"
			onclick={saveResult}
			style="flex:0 0 auto;height:36px;box-sizing:border-box;padding:0 16px 0 12px;border-radius:18px;background:rgb(63,125,58);color:rgb(255,255,255);display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;white-space:nowrap;box-shadow:rgba(63,125,58,0.25) 0 4px 10px;"
		>
			<NgIcon name="save" size={16} stroke="#FFFFFF" strokeWidth={2.2} />
			{saved ? 'Đã lưu vào Hồ sơ vườn' : 'Lưu vào Hồ sơ vườn'}
			<NgIcon name="chevron-right" size={16} stroke="#FFFFFF" strokeWidth={2.4} />
		</button>
	</div>

	<form
		onsubmit={submitFollowUp}
		style="position:absolute;left:16px;right:16px;top:756px;height:56px;box-sizing:border-box;display:flex;align-items:center;gap:10px;margin:0;"
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Chụp ảnh khác"
			onclick={() => void goto('/capture')}
			style="flex:0 0 auto;width:52px;height:52px;box-sizing:border-box;border-radius:50%;background:rgb(255,255,255);border:1px solid rgb(220,232,212);display:flex;align-items:center;justify-content:center;"
		>
			<NgIcon name="scan-corners" size={22} stroke="#3F7D3A" />
		</button>
		<div
			class="ng-field"
			style="flex:1;height:52px;box-sizing:border-box;border-radius:26px;background:rgb(255,255,255);border:1px solid rgb(220,232,212);display:flex;align-items:center;padding:0 18px;min-width:0;"
		>
			<MockInput
				bind:value={followUp}
				aria-label="Hỏi thêm về kết quả này"
				placeholder="Hỏi thêm về kết quả này…"
				style="font-size:15px;"
			/>
		</div>
		<button
			type="submit"
			class="ng-btn"
			aria-label="Hỏi bằng giọng nói"
			style="flex:0 0 auto;width:52px;height:52px;border-radius:50%;background:rgb(63,125,58);display:flex;align-items:center;justify-content:center;box-shadow:rgba(63,125,58,0.3) 0 6px 14px;"
		>
			<NgIcon name="mic" size={22} stroke="#FFFFFF" />
		</button>
	</form>
</div>
