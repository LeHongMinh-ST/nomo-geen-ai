<script lang="ts">
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import NgIcon from './NgIcon.svelte';

	interface ForecastDay {
		day: string;
		date: string;
		rain: string;
		high: string;
		low: string;
		tip: string;
	}

	const days: ForecastDay[] = [
		{ day: 'Hôm nay', date: '19/12', rain: '20%', high: '19°', low: '11°', tip: 'Tưới nước buổi sáng' },
		{ day: 'Chủ nhật', date: '20/12', rain: '10%', high: '17°', low: '11°', tip: 'Rét, phủ nilon' },
		{ day: 'Thứ Hai', date: '21/12', rain: '60%', high: '18°', low: '13°', tip: 'Hoãn phun thuốc' },
		{
			day: 'Thứ Ba',
			date: '22/12',
			rain: '70%',
			high: '17°',
			low: '14°',
			tip: 'Mưa to, kiểm tra thoát nước',
		},
		{ day: 'Thứ Tư', date: '23/12', rain: '30%', high: '20°', low: '13°', tip: 'Thuận lợi gieo rau' },
		{ day: 'Thứ Năm', date: '24/12', rain: '5%', high: '22°', low: '14°', tip: 'Phun thuốc được' },
		{ day: 'Thứ Sáu', date: '25/12', rain: '0%', high: '23°', low: '15°', tip: 'Nắng đẹp' },
	];
</script>

<svelte:head>
	<title>NomoGreen AI - Thời tiết 7 ngày</title>
</svelte:head>

<div class="ng-frame">
	<div
		style="position:absolute;left:0;right:0;top:52px;height:44px;display:flex;align-items:center;padding:0 16px;gap:12px;"
	>
		<button
			type="button"
			class="ng-btn"
			aria-label="Quay lại"
			onclick={() => goBack('/home')}
			style="width:36px;height:36px;border-radius:50%;background:rgb(255,255,255);display:flex;align-items:center;justify-content:center;box-shadow:rgba(0,0,0,0.08) 0 2px 8px;"
		>
			<NgIcon name="chevron-left" size={18} stroke="#1F2A1F" strokeWidth={2.2} />
		</button>
		<h1 style="margin:0;font-size:20px;font-weight:800;color:#1f2a1f;">Thời tiết 7 ngày</h1>
	</div>

	<div style="position:absolute;inset:112px 0 0;overflow:hidden;padding:0 16px;">
		<div
			style="box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:16px 18px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;"
		>
			<div
				style="display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:rgb(74,92,71);"
			>
				<NgIcon name="pin" size={14} stroke="#4A5C47" />
				Đông Anh, Hà Nội · Thứ Bảy 19/12
			</div>
			<div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
				<div style="display:flex;align-items:center;gap:10px;">
					<svg width="52" height="52" viewBox="0 0 48 48" aria-hidden="true">
						<circle cx="18" cy="16" r="9" fill="#F5B82E" />
						<path d="M14 36h22a7 7 0 0 0 0-14 9 9 0 0 0-17-2 6 6 0 0 0-5 16z" fill="#E9EEF2" />
					</svg>
					<div>
						<div style="font-size:42px;font-weight:800;line-height:1;">16°C</div>
						<div style="margin-top:2px;font-size:15px;color:rgb(74,92,71);">
							Nhiều mây · Cao 19° · Thấp 11°
						</div>
					</div>
				</div>
			</div>
			<div style="margin-top:12px;display:flex;gap:8px;">
				<div
					style="flex:1;background:rgb(238,247,232);border-radius:12px;padding:8px 10px;font-size:13px;color:rgb(74,92,71);"
				>
					Độ ẩm <b style="color:rgb(31,42,31);">82%</b>
				</div>
				<div
					style="flex:1;background:rgb(238,247,232);border-radius:12px;padding:8px 10px;font-size:13px;color:rgb(74,92,71);"
				>
					Mưa <b style="color:rgb(31,42,31);">2 mm</b>
				</div>
				<div
					style="flex:1;background:rgb(238,247,232);border-radius:12px;padding:8px 10px;font-size:13px;color:rgb(74,92,71);"
				>
					Gió <b style="color:rgb(31,42,31);">12 km/h</b>
				</div>
			</div>
		</div>

		<div
			style="margin-top:12px;display:flex;gap:10px;align-items:flex-start;background:rgb(255,246,214);border-radius:16px;padding:12px 14px;"
		>
			<span style="flex:0 0 auto;margin-top:1px;display:flex;">
				<NgIcon name="alert" size={20} stroke="#8A5A00" />
			</span>
			<div style="font-size:14px;line-height:1.45;color:rgb(31,42,31);">
				<b>Rét đậm đêm 20/12 (11°C):</b> phủ nilon luống cải, che chuồng gà.
			</div>
		</div>

		<div
			style="margin-top:12px;box-sizing:border-box;background:rgb(255,255,255);border-radius:22px;padding:6px 18px;box-shadow:rgba(30,60,30,0.06) 0 4px 16px;"
		>
			{#each days as day (day.day)}
				<div class="ng-w-row">
					<div class="ng-w-day">{day.day}<small>{day.date}</small></div>
					<div class="ng-w-rain">{day.rain}</div>
					<div class="ng-w-temp">{day.high} <span>{day.low}</span></div>
					<div class="ng-w-tip">{day.tip}</div>
				</div>
			{/each}
		</div>

		<div
			style="margin-top:12px;font-size:13px;line-height:1.5;color:rgb(122,138,118);text-align:center;"
		>
			Dự báo do AI tổng hợp, cập nhật lúc 07:00 hôm nay.
		</div>
	</div>
</div>
