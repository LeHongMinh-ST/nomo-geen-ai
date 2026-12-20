<script lang="ts">
	import { NgIcon } from '#lib/components';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';

	type HistoryCategory = 'all' | 'crop' | 'livestock' | 'aquaculture';

	interface HistoryItem {
		id: string;
		title: string;
		desc: string;
		category: Exclude<HistoryCategory, 'all'>;
		image: string;
		imageAlign?: 'xMidYMid' | 'xMidYMin';
		status: string;
		statusBg: string;
		statusColor: string;
	}

	interface HistoryGroup {
		label: string;
		items: HistoryItem[];
	}

	const categories: Array<{
		id: HistoryCategory;
		label: string;
		style: string;
	}> = [
		{ id: 'all', label: 'Tất cả', style: 'background:rgb(63,125,58);color:rgb(255,255,255);' },
		{
			id: 'crop',
			label: 'Trồng trọt',
			style:
				'background:rgb(255,255,255);color:rgb(63,125,58);border:1.5px solid rgb(207,224,200);',
		},
		{
			id: 'livestock',
			label: 'Chăn nuôi',
			style:
				'background:rgb(255,255,255);color:rgb(138,90,0);border:1.5px solid rgb(232,217,176);',
		},
		{
			id: 'aquaculture',
			label: 'Thuỷ sản',
			style:
				'background:rgb(255,255,255);color:rgb(47,95,168);border:1.5px solid rgb(201,216,238);',
		},
	];

	const savedGreen = {
		status: 'Đã lưu',
		statusBg: 'rgb(238,247,232)',
		statusColor: 'rgb(63,125,58)',
	};
	const pendingAmber = {
		status: 'Chờ lưu',
		statusBg: 'rgb(255,246,214)',
		statusColor: 'rgb(138,90,0)',
	};

	const groups: HistoryGroup[] = [
		{
			label: 'Hôm nay',
			items: [
				{
					id: 'crop-spots',
					title: 'Đốm vàng lá cải',
					desc: 'Trồng trọt · 07:20 · Cải bắp luống 3',
					category: 'crop',
					image: asset('mock/scan-crop.jpg'),
					...savedGreen,
				},
			],
		},
		{
			label: 'Hôm qua',
			items: [
				{
					id: 'healthy-flock',
					title: 'Đàn gà khoẻ mạnh',
					desc: 'Chăn nuôi · 17:45 · Chuồng gà sau nhà',
					category: 'livestock',
					image: asset('mock/scan-livestock.jpg'),
					...pendingAmber,
				},
			],
		},
		{
			label: '15/12',
			items: [
				{
					id: 'koi-white-spots',
					title: 'Cá koi có đốm trắng',
					desc: 'Thuỷ sản · 09:10 · Ao cá sau vườn',
					category: 'aquaculture',
					image: asset('mock/scan-fish.jpg'),
					imageAlign: 'xMidYMin',
					...savedGreen,
				},
				{
					id: 'water-spinach-worms',
					title: 'Rau muống bị sâu ăn lá',
					desc: 'Trồng trọt · 08:05 · Rau muống ruộng Uy Nỗ',
					category: 'crop',
					image: asset('mock/scan-crop.jpg'),
					...savedGreen,
				},
			],
		},
	];

	let filter = $state<HistoryCategory>('all');
	const visibleGroups = $derived(
		groups
			.map((group) => ({
				label: group.label,
				items:
					filter === 'all' ? group.items : group.items.filter((item) => item.category === filter),
			}))
			.filter((group) => group.items.length > 0),
	);
</script>

<svelte:head>
	<title>NomoGreen AI - Lịch sử quét</title>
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
		<h1 style="margin:0;font-size:20px;line-height:28px;font-weight:600;color:#1f2a1f;">
			Lịch sử quét
		</h1>
	</div>

	<div
		style="position:absolute;left:16px;right:16px;top:112px;display:flex;gap:8px;overflow-x:auto;overflow-y:hidden;padding-bottom:2px;"
	>
		{#each categories as category (category.id)}
			{@const selected = filter === category.id}
			<button
				type="button"
				role="tab"
				aria-selected={selected}
				class="ng-btn ng-chip"
				onclick={() => (filter = category.id)}
				style={selected
					? 'background:rgb(63,125,58);color:rgb(255,255,255);font-weight:600;'
					: category.style}
			>
				{category.label}
			</button>
		{/each}
	</div>

	<div style="position:absolute;inset:166px 0 0;overflow-y:auto;overflow-x:hidden;padding:0 16px 24px;">
		{#each visibleGroups as group (group.label)}
			<div class="ng-grp">{group.label}</div>
			{#each group.items as item (item.id)}
				<button
					type="button"
					class="ng-btn ng-hcard"
					style="width:100%;text-align:left;"
					aria-label="{item.title} - {item.desc} - {item.status}"
					onclick={() => void goto('/diagnosis')}
				>
					<span class="ng-th">
						<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
							<image
								href={item.image}
								x="0"
								y="0"
								width="64"
								height="64"
								preserveAspectRatio="{item.imageAlign ?? 'xMidYMid'} slice"
							/>
						</svg>
					</span>
					<span style="flex:1;min-width:0;display:block;">
						<span class="ng-hcard-title" style="display:block;">{item.title}</span>
						<span class="ng-hcard-desc" style="display:block;">{item.desc}</span>
					</span>
					<span
						class="ng-h-tag"
						style="background:{item.statusBg};color:{item.statusColor};">{item.status}</span
					>
				</button>
			{/each}
		{/each}
	</div>
</div>
