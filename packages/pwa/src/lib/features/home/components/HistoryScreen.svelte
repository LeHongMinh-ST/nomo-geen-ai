<script lang="ts">
	import { onMount } from 'svelte';
	import { NgIcon } from '#lib/components';
	import { historyItemFromCase } from '#lib/features/diagnosis';
	import { api, apiErrorMessage, type DiagnosisCaseResponse } from '#lib/kernel/api';
	import { goBack } from '#lib/kernel/navigation/app-navigation';
	import { goto } from '$app/navigation';
	import { asset } from '$app/paths';

	type HistoryCategory = 'all' | 'crop' | 'livestock' | 'aquaculture';
	type DomainCategory = Exclude<HistoryCategory, 'all'>;

	interface HistoryItem {
		id: string;
		title: string;
		desc: string;
		category: DomainCategory;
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

	const categoryMeta: Record<
		DomainCategory,
		{ label: string; image: string; imageAlign: 'xMidYMid' | 'xMidYMin' }
	> = {
		crop: {
			label: 'Trồng trọt',
			image: asset('mock/scan-crop.jpg'),
			imageAlign: 'xMidYMid',
		},
		livestock: {
			label: 'Chăn nuôi',
			image: asset('mock/scan-livestock.jpg'),
			imageAlign: 'xMidYMid',
		},
		aquaculture: {
			label: 'Thuỷ sản',
			image: asset('mock/scan-fish.jpg'),
			imageAlign: 'xMidYMin',
		},
	};

	function categoryForDomain(domain: string): DomainCategory {
		const normalized = (domain ?? '').toUpperCase();
		if (normalized === 'LIVESTOCK') return 'livestock';
		if (normalized === 'AQUA' || normalized === 'AQUACULTURE') return 'aquaculture';
		return 'crop';
	}

	function statusStyle(tone: string): { bg: string; color: string } {
		if (tone === 'danger') return { bg: 'rgb(255,235,235)', color: 'rgb(180,40,40)' };
		if (tone === 'warn' || tone === 'info') {
			return { bg: 'rgb(255,246,214)', color: 'rgb(138,90,0)' };
		}
		return { bg: 'rgb(238,247,232)', color: 'rgb(63,125,58)' };
	}

	function dayLabel(createdAt: string): string {
		const date = new Date(createdAt);
		if (Number.isNaN(date.getTime())) return 'Gần đây';
		const today = new Date();
		const dayStart = (value: Date) =>
			new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
		const diffDays = Math.round((dayStart(today) - dayStart(date)) / 86_400_000);
		if (diffDays <= 0) return 'Hôm nay';
		if (diffDays === 1) return 'Hôm qua';
		return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
	}

	let cases = $state<DiagnosisCaseResponse[]>([]);
	let loading = $state(true);
	let error = $state('');
	let filter = $state<HistoryCategory>('all');

	onMount(() => {
		let cancelled = false;
		void api
			.listDiagnosisCases()
			.then((response) => {
				if (!cancelled) cases = response;
			})
			.catch((cause) => {
				if (!cancelled) error = apiErrorMessage(cause);
			})
			.finally(() => {
				if (!cancelled) loading = false;
			});
		return () => {
			cancelled = true;
		};
	});

	const items = $derived<HistoryItem[]>(
		cases.map((diagnosisCase) => {
			const view = historyItemFromCase(diagnosisCase);
			const category = categoryForDomain(view.subjectDomain);
			const meta = categoryMeta[category];
			const style = statusStyle(view.tone);
			return {
				id: view.caseId,
				title: view.title,
				desc: `${meta.label} · ${view.timeLabel} · ${view.subtitle}`,
				category,
				image: meta.image,
				imageAlign: meta.imageAlign,
				status: view.statusLabel,
				statusBg: style.bg,
				statusColor: style.color,
			};
		}),
	);

	const visibleGroups = $derived.by<HistoryGroup[]>(() => {
		const filtered = filter === 'all' ? items : items.filter((item) => item.category === filter);
		const groups = new Map<string, HistoryItem[]>();
		for (const item of filtered) {
			const key = dayLabel(
				cases.find((diagnosisCase) => diagnosisCase.caseId === item.id)?.createdAt ?? '',
			);
			const group = groups.get(key) ?? [];
			group.push(item);
			groups.set(key, group);
		}
		return [...groups.entries()].map(([label, groupItems]) => ({
			label,
			items: groupItems,
		}));
	});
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
		{#if loading}
			<div class="ng-grp">Lịch sử quét</div>
			<p style="margin:0;font-size:15px;line-height:1.45;color:rgb(74,92,71);">
				Đang tải lịch sử chẩn đoán…
			</p>
		{:else if error}
			<div class="ng-grp">Lịch sử quét</div>
			<p role="alert" style="margin:0;font-size:15px;line-height:1.45;color:rgb(180,40,40);">
				Không tải được lịch sử chẩn đoán: {error}
			</p>
			<button
				type="button"
				class="ng-btn ng-chip"
				onclick={() => {
					loading = true;
					error = '';
					void api
						.listDiagnosisCases()
						.then((response) => (cases = response))
						.catch((cause) => (error = apiErrorMessage(cause)))
						.finally(() => (loading = false));
				}}
				style="margin-top:12px;background:rgb(63,125,58);color:rgb(255,255,255);"
			>
				Thử lại
			</button>
		{:else if visibleGroups.length === 0}
			<div class="ng-grp">Chưa có lượt quét</div>
			<p style="margin:0;font-size:15px;line-height:1.45;color:rgb(74,92,71);">
				Ảnh cô chụp và kết quả chẩn đoán sẽ được lưu tại đây.
			</p>
		{:else}
			{#each visibleGroups as group (group.label)}
				<div class="ng-grp">{group.label}</div>
				{#each group.items as item (item.id)}
					<button
						type="button"
						class="ng-btn ng-hcard"
						style="width:100%;text-align:left;"
						aria-label="{item.title} - {item.desc} - {item.status}"
						onclick={() => void goto(`/diagnosis?case=${encodeURIComponent(item.id)}`)}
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
		{/if}
	</div>
</div>
