<script lang="ts">
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';
	import MockBottomNav from './MockBottomNav.svelte';
	import NgIcon from './NgIcon.svelte';

	let selectedGarden = $state(0);
</script>

<svelte:head>
	<title>NomoGreen AI - Hồ sơ vườn</title>
</svelte:head>

<div class="ng-frame ng-frame--tall">
	<svg
		width="390"
		height="150"
		viewBox="0 0 390 150"
		aria-hidden="true"
		style="position:absolute;left:0;top:0;"
	>
		<defs>
			<linearGradient id="ng-profile-cv" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#2A5E27" />
				<stop offset="1" stop-color="#3F7D3A" />
			</linearGradient>
		</defs>
		<rect width="390" height="150" fill="url(#ng-profile-cv)" />
		<circle cx="330" cy="40" r="46" fill="#F5B82E" opacity="0.18" />
		<circle cx="330" cy="40" r="28" fill="#F5B82E" opacity="0.9" />
		<path d="M0 118 Q100 96 200 114 T390 110 L390 150 L0 150 Z" fill="#4E9446" opacity="0.85" />
		<path d="M0 134 Q120 116 230 132 T390 128 L390 150 L0 150 Z" fill="#5FA553" />
	</svg>
	<button
		type="button"
		class="ng-btn"
		aria-label="Sửa thông tin vườn"
		onclick={() => void goto('/profile/info')}
		style="position:absolute;right:16px;top:56px;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,0.9);display:flex;align-items:center;justify-content:center;"
	>
		<NgIcon name="edit" size={18} stroke="#33432F" />
	</button>

	<div
		style="position:absolute;left:20px;top:100px;width:76px;height:76px;border-radius:50%;background:rgb(255,255,255);padding:3px;box-sizing:border-box;box-shadow:rgba(0,0,0,0.12) 0 4px 12px;"
	>
		<div style="width:70px;height:70px;border-radius:50%;overflow:hidden;">
			<svg width="70" height="70" viewBox="0 0 70 70" aria-label="Ảnh chú Cảnh" role="img">
				<image
					href={asset('mock/avatar.jpg')}
					x="0"
					y="0"
					width="70"
					height="70"
					preserveAspectRatio="xMidYMid slice"
				/>
			</svg>
		</div>
	</div>
	<div style="position:absolute;left:108px;top:186px;">
		<div style="font-size:22px;font-weight:800;line-height:1.2;">Chú Cảnh</div>
		<div style="margin-top:3px;font-size:14px;color:rgb(74,92,71);">
			Chủ vườn · Đông Anh, Hà Nội
		</div>
	</div>

	<div style="position:absolute;inset:240px 0 84px;overflow:hidden;">
		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">1</div>
					<div class="ng-pttl">Khu vườn của bạn</div>
				</div>
			</div>
			<div style="margin-top:10px;display:flex;gap:8px;">
				<button
					type="button"
					class="ng-btn"
					onclick={() => (selectedGarden = 0)}
					style="height:30px;box-sizing:border-box;padding:0 12px;border-radius:15px;font-size:14px;font-weight:700;display:flex;align-items:center;white-space:nowrap;{selectedGarden ===
					0
						? 'background:rgb(63,125,58);color:rgb(255,255,255);'
						: 'background:rgb(238,247,232);color:rgb(63,125,58);'}"
				>
					Sau nhà · 100 m²
				</button>
				<button
					type="button"
					class="ng-btn"
					onclick={() => (selectedGarden = 1)}
					style="height:30px;box-sizing:border-box;padding:0 12px;border-radius:15px;font-size:14px;font-weight:700;display:flex;align-items:center;white-space:nowrap;{selectedGarden ===
					1
						? 'background:rgb(63,125,58);color:rgb(255,255,255);'
						: 'background:rgb(238,247,232);color:rgb(63,125,58);'}"
				>
					Ruộng Uy Nỗ · 300 m²
				</button>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Vị trí</div>
				<div class="ng-pv">Sau nhà · Uy Nỗ, Đông Anh</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Loại đất</div>
				<div class="ng-pv">Thịt nhẹ</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Đang trồng</div>
				<div class="ng-pv">Rau cải, rau muống</div>
			</div>
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">2</div>
					<div class="ng-pttl">Kế hoạch sản xuất</div>
				</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Vụ đông 2026 · Rau cải</div>
				<span class="ng-ptag" style="background:rgb(238,247,232);color:rgb(63,125,58);"
					>Đang chạy</span
				>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Vụ xuân 2027 · Rau muống</div>
				<span class="ng-ptag" style="background:rgb(238,242,246);color:rgb(74,92,71);">Nháp</span>
			</div>
			<div class="ng-pscope">
				Đang xem: <b style="color:rgb(31,42,31);">Sau nhà · Vụ đông 2026</b>
			</div>
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">3</div>
					<div class="ng-pttl">Lịch nhắc chăm sóc</div>
				</div>
				<button
					type="button"
					class="ng-btn ng-pedit"
					onclick={() => void goto('/profile/settings')}
				>
					<NgIcon name="mic" size={14} stroke="#3F7D3A" strokeWidth={2.2} />
					Sửa
				</button>
			</div>
			<div class="ng-pitem">
				<span class="ng-pic"><NgIcon name="flask" size={15} stroke="#3F7D3A" /></span>
				<div style="flex:1;">
					<div class="ng-pt">Phun thuốc gốc đồng</div>
					<div class="ng-pd">Hôm nay · 17:00 · cách ly 3 ngày</div>
				</div>
			</div>
			<div class="ng-pitem">
				<span class="ng-pic"><NgIcon name="sprout" size={15} stroke="#3F7D3A" /></span>
				<div style="flex:1;">
					<div class="ng-pt">Bón thúc phân hữu cơ</div>
					<div class="ng-pd">03/01 · 10 kg cho 100 m²</div>
				</div>
			</div>
			<div class="ng-pitem">
				<span class="ng-pic"><NgIcon name="drop" size={15} stroke="#3F7D3A" /></span>
				<div style="flex:1;">
					<div class="ng-pt">Tưới gốc</div>
					<div class="ng-pd">Hằng ngày · buổi sáng</div>
				</div>
			</div>
			<div class="ng-pscope">
				Theo: <b style="color:rgb(31,42,31);">Sau nhà · Vụ đông 2026</b>
			</div>
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">4</div>
					<div class="ng-pttl">Dự đoán sản lượng</div>
				</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Sản lượng dự kiến</div>
				<div class="ng-pv" style="color:rgb(63,125,58);font-size:17px;">≈ 120 kg</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Thời điểm thu</div>
				<div class="ng-pv">Giữa tháng 1</div>
			</div>
			<div class="ng-pscope">
				Theo: <b style="color:rgb(31,42,31);">Sau nhà · Vụ đông 2026</b>
			</div>
		</section>

		<section class="ng-pcard">
			<div class="ng-phead">
				<div>
					<div class="ng-pnum">5</div>
					<div class="ng-pttl">Đánh giá sản phẩm</div>
				</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Điểm trung bình</div>
				<div class="ng-pv" style="color:rgb(138,90,0);">4.8 / 5</div>
			</div>
			<div class="ng-pkv">
				<div class="ng-pk">Số lượt đánh giá</div>
				<div class="ng-pv">12</div>
			</div>
			<div class="ng-pscope">
				Theo: <b style="color:rgb(31,42,31);">Sau nhà · Rau cải</b>
			</div>
		</section>
	</div>

	<MockBottomNav active="profile" />
</div>
