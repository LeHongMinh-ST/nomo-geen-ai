<script lang="ts">
	import { NgIcon } from '#lib/components';
	import { getScanField, parseScanField, type ScanField, setScanField } from '#lib/features/home';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';
	import { page } from '$app/state';

	const tabs: Array<{ id: ScanField; label: string }> = [
		{ id: 'crop', label: 'Trồng trọt' },
		{ id: 'livestock', label: 'Chăn nuôi' },
		{ id: 'aquaculture', label: 'Thuỷ sản' },
	];

	const previews: Record<
		ScanField,
		{ image: string; hint: string; ariaLabel: string }
	> = {
		crop: {
			image: asset('mock/scan-crop.jpg'),
			hint: 'Chụp cả mặt trên và mặt dưới lá, tránh ngược sáng.',
			ariaLabel: 'Khung camera đang nhìn vào lá cây',
		},
		livestock: {
			image: asset('mock/scan-livestock.jpg'),
			hint: 'Chụp toàn thân con vật, tránh ngược sáng.',
			ariaLabel: 'Khung camera đang nhìn vào đàn gà',
		},
		aquaculture: {
			image: asset('mock/scan-fish.jpg'),
			hint: 'Chụp rõ con cá, tránh loá mặt nước.',
			ariaLabel: 'Khung camera đang nhìn xuống Ao cá',
		},
	};

	const segments = page.url.pathname.split('/').filter(Boolean);
	const requested =
		parseScanField(page.url.searchParams.get('field')) ??
		parseScanField(page.url.searchParams.get('scan')) ??
		(segments[0] === 'capture' && segments[1] ? parseScanField(segments[1]) : undefined);
	let active = $state<ScanField>(requested ?? getScanField());
	let flashKey = $state(0);
	const preview = $derived(previews[active]);

	function selectField(field: ScanField): void {
		active = field;
		setScanField(field);
	}

	function triggerFlash(): void {
		flashKey += 1;
	}
</script>

<svelte:head>
	<title>NomoGreen AI - Chụp ảnh quét</title>
</svelte:head>

<div class="ng-frame capture-frame" style="background:rgb(0,0,0);color:rgb(255,255,255);">
	<svg
		width="100%"
		height="100%"
		viewBox="0 0 390 844"
		preserveAspectRatio="xMidYMid slice"
		aria-label={preview.ariaLabel}
		role="img"
		style="position:absolute;inset:0;width:100%;height:100%;"
	>
		<image
			href={preview.image}
			x="0"
			y="0"
			width="390"
			height="844"
			preserveAspectRatio="xMidYMid slice"
		/>
	</svg>

	<div
		style="position:absolute;left:0;right:0;top:0;height:200px;background:linear-gradient(rgba(0,0,0,0.55),rgba(0,0,0,0));"
	>
	</div>
	<div
		style="position:absolute;left:0;right:0;bottom:0;height:264px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,0.7));"
	>
	</div>

	<button
		type="button"
		class="ng-btn"
		aria-label="Quay lại"
		onclick={() => goBack('/home')}
		style="position:absolute;left:16px;top:52px;z-index:1;width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,0.22);display:flex;align-items:center;justify-content:center;"
	>
		<NgIcon name="chevron-left" size={22} stroke="#FFFFFF" strokeWidth={2.2} />
	</button>
	<h1
		style="position:absolute;left:0;right:0;top:60px;z-index:1;margin:0;text-align:center;font-size:20px;line-height:28px;font-weight:600;color:#fff;pointer-events:none;"
	>
		Quét sâu bệnh
	</h1>
	<button
		type="button"
		class="ng-btn"
		aria-label="Bật đèn flash"
		onclick={triggerFlash}
		style="position:absolute;right:16px;top:52px;z-index:1;width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,0.22);display:flex;align-items:center;justify-content:center;"
	>
		<NgIcon name="flash" size={22} stroke="#FFFFFF" />
	</button>

	<div
		style="position:absolute;left:0;right:0;top:112px;z-index:1;display:flex;justify-content:center;gap:8px;"
	>
		{#each tabs as tab (tab.id)}
			{@const selected = active === tab.id}
			<button
				type="button"
				role="tab"
				aria-selected={selected}
				class="ng-btn"
				onclick={() => selectField(tab.id)}
				style="height:40px;box-sizing:border-box;padding:0 16px;border-radius:20px;display:flex;align-items:center;font-size:15px;{selected
					? 'background:rgb(63,125,58);font-weight:600;box-shadow:rgba(0,0,0,0.2) 0 4px 12px;'
					: 'background:rgba(255,255,255,0.22);font-weight:500;'}"
			>
				{tab.label}
			</button>
		{/each}
	</div>

	<div
		style="position:absolute;left:50%;top:180px;width:310px;height:360px;border-radius:24px;transform:translateX(-50%);box-shadow:rgba(0,0,0,0.45) 0 0 0 1000px;"
	>
		<div style="position:absolute;inset:0;border-radius:24px;overflow:hidden;">
			<div
				class="ng-scanline"
				style="position:absolute;left:12px;right:12px;top:12px;height:3px;border-radius:2px;background:linear-gradient(90deg,rgba(168,230,138,0),rgb(168,230,138),rgba(168,230,138,0));box-shadow:rgb(168,230,138) 0 0 14px;"
			></div>
		</div>
		<svg
			width="310"
			height="360"
			viewBox="0 0 310 360"
			fill="none"
			stroke="#A8E68A"
			stroke-width="5"
			stroke-linecap="round"
			aria-hidden="true"
			style="position:absolute;left:0;top:0;"
		>
			<path d="M3 34 V3 H34 M276 3 H307 V34 M307 326 V357 H276 M34 357 H3 V326"></path>
		</svg>
	</div>

	<div
		style="position:absolute;left:20px;right:20px;top:606px;text-align:center;font-size:15px;line-height:1.45;color:rgba(255,255,255,0.92);"
	>
		{preview.hint}
	</div>

	<div
		style="position:absolute;left:0;right:0;bottom:calc(54px + env(safe-area-inset-bottom, 0px));z-index:1;display:flex;flex-direction:column;gap:14px;"
	>
		<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;justify-items:center;padding:0 24px;box-sizing:border-box;">
			<button
				type="button"
				class="ng-btn"
				aria-label="Ảnh gần đây"
				onclick={() => void goto('/history')}
				style="width:56px;height:56px;box-sizing:border-box;border-radius:14px;border:2px solid rgb(255,255,255);overflow:hidden;background:rgb(238,247,232);display:flex;align-items:center;justify-content:center;"
			>
				<svg width="52" height="52" viewBox="0 0 52 52" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Ảnh gần đây">
					<image
						href={asset('mock/scan-livestock.jpg')}
						x="0"
						y="0"
						width="52"
						height="52"
						preserveAspectRatio="xMidYMid slice"
					/>
				</svg>
			</button>
			<button
				type="button"
				class="ng-btn"
				aria-label="Chụp ảnh"
				onclick={() => void goto('/voice?capture=1')}
				style="width:84px;height:84px;box-sizing:border-box;border-radius:50%;border:5px solid rgb(255,255,255);display:flex;align-items:center;justify-content:center;"
			>
				<span
					style="width:68px;height:68px;border-radius:50%;background:rgb(63,125,58);box-shadow:rgba(0,0,0,0.3) 0 4px 14px;display:block;"
				></span>
			</button>
			<button
				type="button"
				class="ng-btn"
				aria-label="Lịch sử"
				onclick={() => void goto('/history')}
				style="width:56px;height:56px;box-sizing:border-box;border-radius:50%;background:rgba(255,255,255,0.22);display:flex;align-items:center;justify-content:center;"
			>
				<NgIcon name="clock" size={24} stroke="#FFFFFF" />
			</button>
		</div>
		<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));justify-items:center;padding:0 24px;box-sizing:border-box;font-size:14px;font-weight:600;color:rgba(255,255,255,0.92);">
			<button
				type="button"
				class="ng-btn"
				style="width:100px;text-align:center;font-weight:600;color:inherit;"
				onclick={() => void goto('/history')}>Ảnh gần đây</button
			>
			<button
				type="button"
				class="ng-btn"
				style="width:100px;text-align:center;font-weight:600;color:inherit;"
				onclick={() => void goto('/voice?capture=1')}>Chụp</button
			>
			<button
				type="button"
				class="ng-btn"
				style="width:100px;text-align:center;font-weight:600;color:inherit;"
				onclick={() => void goto('/history')}>Lịch sử</button
			>
		</div>
	</div>

	{#if flashKey > 0}
		{#key flashKey}
			<div class="ng-flash" style="position:absolute;inset:0;background:rgb(255,255,255);"></div>
		{/key}
	{/if}
</div>

<style>
	.capture-frame {
		height: 100dvh;
		min-height: 844px;
		max-height: none;
	}
</style>
