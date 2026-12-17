<script lang="ts">
	import type { NavValue } from '#lib/components';
	import {
		Badge,
		BottomNav,
		BottomSheet,
		Button,
		Card,
		ChatComposer,
		Chip,
		ConfirmDialog,
		CountdownRing,
		EmptyState,
		ErrorState,
		HeaderLandscape,
		Icon,
		IconButton,
		type IconName,
		NavIcon,
		PageHeader,
		PotPlant,
		SearchField,
		SectionHeader,
		SegmentedTabs,
		type SegmentItem,
		SkeletonRow,
		TextField,
		TextLink,
		Timeline,
		type TimelineItem, 
		Toast,
		TrendBadge,
		VerdictCard
	} from '#lib/components';
	import { asset } from '$app/paths';

	let search = $state('');
	let fieldName = $state('Vườn rau sau nhà');
	let fieldArea = $state('');
	let chat = $state('');
	let segment = $state('san-xuat');
	let filter = $state('rau-la');
	let crop = $state('cai-ngot');
	let domain = $state('trong-trot');
	let largeText = $state(false);
	let sheetOpen = $state(false);
	let confirmOpen = $state(false);
	let toastOpen = $state(false);
	let navActive = $state<NavValue>('trang-chu');

	$effect(() => {
		if (largeText) document.documentElement.dataset.textScale = 'large';
		else delete document.documentElement.dataset.textScale;
		return () => {
			delete document.documentElement.dataset.textScale;
		};
	});

	const segments: SegmentItem[] = [
		{ value: 'san-xuat', label: 'Sản xuất' },
		{ value: 'nhat-ky', label: 'Nhật ký' },
		{ value: 'lich', label: 'Lịch' },
		{ value: 'bao-cao', label: 'Báo cáo' }
	];

	const colorGroups = [
		{
			title: 'Xanh lá · Primary',
			items: ['green-700', 'green-600', 'green-500', 'green-action', 'green-leaf', 'green-deep', 'green-soft', 'green-pressed']
		},
		{
			title: 'Mint · Nền & viền',
			items: ['mint-50', 'mint-100', 'mint-200', 'mint-300', 'header-bg', 'line', 'line-soft', 'divider', 'card-border', 'card-border-soft']
		},
		{
			title: 'Xanh dương · Phụ',
			items: ['blue-600', 'blue-500', 'blue-50', 'blue-100', 'blue-200', 'blue-300', 'blue-pressed']
		},
		{
			title: 'Trạng thái',
			items: ['yellow-500', 'yellow-50', 'yellow-ink', 'orange-500', 'orange-600', 'orange-50', 'orange-ink', 'orange-border', 'red-500', 'red-50', 'red-wash', 'red-ink', 'red-border']
		},
		{
			title: 'Neutral',
			items: ['ink', 'ink-2', 'ink-3', 'ink-4', 'ink-placeholder', 'surface-page', 'surface-board', 'surface-tint', 'surface-fill', 'surface-skeleton', 'disabled-bg']
		}
	];

	const baseIcons: IconName[] = [
		'nhan-dien', 'sau-benh', 'vat-tu', 'an-toan', 'lich', 'nhat-ky', 'tuoi', 'thoi-tiet',
		'gia-ca', 'chuyen-gia', 'tin-nhan', 'thuc-don', 'may-anh', 'giong-noi', 'thong-bao', 'menu'
	];
	const domainIcons: IconName[] = [
		'trong-trot', 'ga', 'lon', 'ca', 'tiem-phong', 'thuoc-thu-y', 'trung', 'thuc-an', 'can', 'chuong-trai', 'ao-nuoc'
	];
	const uiIcons: IconName[] = [
		'arrow-left', 'chevron-right', 'chevron-down', 'chevrons-right', 'plus', 'search', 'mic', 'send',
		'chat', 'leaf', 'check', 'x', 'alert-dot', 'alert-circle', 'info', 'trend-up', 'trend-down', 'camera', 'flash',
		'gallery', 'clock', 'wifi-off', 'star', 'briefcase', 'history'
	];

	const timelineItems: TimelineItem[] = [
		{ date: '10/11/2026', title: 'Gieo hạt cải ngọt', description: 'Giống Rado 29 · Luống 2 · 20 g', icon: 'trong-trot' },
		{ date: '24/11/2026', title: 'Bón phân hữu cơ vi sinh', description: 'Sông Gianh · 1 kg', icon: 'thuc-an' },
		{ date: '08/12/2026', title: 'Phun Abamectin 1.8EC', description: 'Trị sâu tơ · cách ly 7 ngày', icon: 'alert-dot', tone: 'warn' },
		{ date: '15/12/2026', title: 'Hết thời gian cách ly', description: 'AI xác nhận an toàn để thu hoạch', icon: 'check', tone: 'brand' },
		{ date: 'Dự kiến 16/12', title: 'Thu hoạch', description: 'Ước tính 3,5 kg', icon: 'clock', tone: 'pending' }
	];

	const typeSamples = [
		{ cls: 'type-display', label: 'Display · 26/34 · 600', text: 'Chào cô Lan!' },
		{ cls: 'type-screen-title', label: 'Screen title · 24/32 · 600', text: 'Chọn cách bắt đầu' },
		{ cls: 'type-hero', label: 'Hero greeting · 22/30 · 600', text: 'Hôm nay vườn thế nào?' },
		{ cls: 'type-section', label: 'Section · 20/28 · 600', text: 'Giá cả thị trường' },
		{ cls: 'type-card-title', label: 'Card title · 17/24 · 600', text: 'Cải ngọt đã an toàn' },
		{ cls: 'type-metric', label: 'Metric · 20/28 · 500', text: '14.000 vnđ' },
		{ cls: 'type-body-l', label: 'Body L · 16/24 · 400', text: 'Chụp lá, chụp nhãn thuốc hoặc hỏi bằng giọng nói' },
		{ cls: 'type-body', label: 'Body · 15/22 · 400', text: 'Đã qua 7 ngày cách ly Abamectin 1.8EC' },
		{ cls: 'type-button', label: 'Button · 17/24 · 500', text: 'Chụp ảnh' },
		{ cls: 'type-caption', label: 'Caption · 13/18 · 400', text: 'Luống 4 · khoảng 10 lít' }
	];
</script>

<svelte:head>
	<title>Design System v2 — NomoGreen</title>
	<meta
		name="description"
		content="Design System v2 của NomoGreen AI: token màu, typography, component và mẫu giao diện PWA."
	/>
</svelte:head>

<div class="app-frame safe-top-page safe-pb-page flex flex-col gap-6 px-4">
	<header class="flex flex-col gap-3">
		<div class="flex items-center justify-between gap-3">
			<img
				src={asset('logo-nomogreen-wordmark.webp')}
				alt="NomoGreen"
				width="167"
				height="30"
				class="block h-[30px] w-[167px]"
			/>
			<Button variant="tonal-green" size="m" onclick={() => (largeText = !largeText)}>
				{largeText ? 'Chữ thường' : 'Chữ lớn ×1,15'}
			</Button>
		</div>
		<h1 class="type-display m-0 text-ink">Design System v2</h1>
		<p class="type-body m-0 text-ink-2">
			Nền tảng giao diện PWA theo <code class="font-mono text-13">packages/pwa/DESIGN.md</code> và mock DS v2: sáng &amp; thoáng, viền trước bóng sau, bo tròn mềm, gần gũi đồng ruộng.
		</p>
	</header>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Màu sắc" />
		{#each colorGroups as group (group.title)}
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">{group.title}</span>
				<div class="grid grid-cols-5 gap-2">
					{#each group.items as token (token)}
						<div class="flex flex-col items-center gap-1" title={token}>
							<span
								class="size-11 rounded-block-sm border border-divider"
								style={`background: var(--color-${token})`}
							></span>
							<span class="w-full truncate text-center text-12 text-ink-2">{token}</span>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Typography" />
		<Card class="flex flex-col gap-3">
			{#each typeSamples as sample (sample.cls)}
				<div class="flex flex-col gap-0.5 border-b border-line-soft pb-2 last:border-0 last:pb-0">
					<span class="type-caption text-ink-2">{sample.label}</span>
					<span class={`${sample.cls} text-ink`}>{sample.text}</span>
				</div>
			{/each}
			<div class="grid grid-cols-2 gap-2 border-t border-line-soft pt-3">
				<div class="bg-gradient-panel flex h-16 items-center justify-center rounded-block text-13 text-ink">gradient-panel</div>
				<div class="bg-gradient-avatar flex h-16 items-center justify-center rounded-block text-13 text-white">gradient-avatar</div>
				<div class="bg-gradient-cta-featured flex h-16 items-center justify-center rounded-block text-13 font-medium text-white">gradient-cta-featured</div>
				<div class="relative h-16 overflow-hidden rounded-block bg-gradient-camera">
					<span class="scanline absolute inset-x-0 h-[2px]"></span>
				</div>
			</div>
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Icon" />
		<Card class="flex flex-col gap-4">
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">16 icon nền tảng · nét 1.5</span>
				<div class="grid grid-cols-4 gap-2.5">
					{#each baseIcons as name (name)}
						<div class="flex flex-col items-center gap-1.5 rounded-pill bg-surface-board p-2">
							<span class="flex size-[52px] items-center justify-center rounded-icon-tile border border-divider bg-white shadow-inset-ring">
								<Icon {name} size={26} strokeWidth={1.5} class="text-green-action" />
							</span>
							<span class="w-full truncate text-center text-12 text-ink-2">{name}</span>
						</div>
					{/each}
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">11 icon lĩnh vực · nét 1.85 · màu green-700</span>
				<div class="grid grid-cols-4 gap-2.5">
					{#each domainIcons as name (name)}
						<div class="flex flex-col items-center gap-1.5 p-2">
							<span class="flex size-12 items-center justify-center rounded-icon-tile-sm border border-divider bg-white shadow-inset-ring">
								<Icon {name} size={24} strokeWidth={1.85} class="text-green-700" />
							</span>
							<span class="w-full truncate text-center text-12 text-ink-2">{name}</span>
						</div>
					{/each}
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Icon điều hướng có lá · viewBox 32 · nét 1.5</span>
				<div class="flex flex-wrap items-center justify-around gap-3 py-1">
					<div class="flex flex-col items-center gap-1 text-green-600">
						<NavIcon name="trang-chu" size={30} />
						<span class="type-caption">Trang chủ</span>
					</div>
					<div class="flex flex-col items-center gap-1 text-ink-2">
						<NavIcon name="chuyen-gia" size={30} />
						<span class="type-caption">Chuyên gia</span>
					</div>
					<div class="flex flex-col items-center gap-1 text-ink-2">
						<NavIcon name="cong-dong" size={30} />
						<span class="type-caption">Cộng đồng</span>
					</div>
					<div class="flex flex-col items-center gap-1 text-ink-2">
						<NavIcon name="ca-nhan" size={30} />
						<span class="type-caption">Cá nhân</span>
					</div>
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Icon UI &amp; hành động · {uiIcons.length} icon</span>
				<div class="flex flex-wrap gap-2">
					{#each uiIcons as name (name)}
						<span class="flex size-10 items-center justify-center rounded-block border border-divider bg-white text-ink-2" title={name}>
							<Icon {name} size={20} strokeWidth={1.75} />
						</span>
					{/each}
				</div>
			</div>
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Button" />
		<Card class="flex flex-col gap-4">
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Chính · L 52px (CTA) · M 44px · Dialog 48px</span>
				<div class="flex flex-wrap items-center gap-2.5">
					<Button variant="primary" size="l">
						<Icon name="camera" size={24} strokeWidth={1.75} />
						Chụp ảnh
					</Button>
					<Button variant="primary" size="m">Lưu</Button>
					<Button variant="primary" size="l" loading>Đang gửi</Button>
					<Button variant="primary" size="l" disabled>Vô hiệu</Button>
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Phụ xanh dương · Tonal xanh lá · Tonal xanh dương · Xóa</span>
				<div class="flex flex-wrap items-center gap-2.5">
					<Button variant="secondary" size="l">Mua gói</Button>
					<Button variant="tonal-green" size="m">
						<Icon name="chat" size={20} strokeWidth={1.75} />
						Hỏi chuyên gia
					</Button>
					<Button variant="tonal-blue" size="m">Tin nhắn</Button>
					<Button variant="danger" size="m">Xóa mục</Button>
					<Button variant="tonal-green" size="m" disabled>Kết nối</Button>
					<Button variant="tonal-blue" size="m" loading>Đang tải</Button>
				</div>
			</div>
			<div class="flex flex-wrap items-center gap-3 border-t border-line-soft pt-3">
				<IconButton label="Quay lại" icon="arrow-left" variant="floating" />
				<IconButton label="Thêm" icon="plus" />
				<IconButton label="Đóng" icon="x" variant="overlay" />
				<Button variant="primary" size="l">
					<Icon name="camera" size={24} strokeWidth={1.75} />
					Chụp ảnh
				</Button>
				<Button variant="tonal-green" size="m">
					<Icon name="giong-noi" size={20} strokeWidth={1.75} />
					Hỏi bằng giọng nói
				</Button>
				<TextLink href="#mau">Liên kết xanh</TextLink>
				<TextLink tone="green" chevron onclick={() => (confirmOpen = true)}>Kiểm tra với AI</TextLink>
			</div>
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Input &amp; chat" />
		<Card class="flex flex-col gap-4">
			<SearchField bind:value={search} />
			<TextField
				label="Tên trang trại"
				bind:value={fieldName}
				hint="Đặt tên dễ nhớ để AI gọi đúng trang trại"
			/>
			<TextField
				label="Diện tích (m²)"
				bind:value={fieldArea}
				type="text"
				inputmode="numeric"
				placeholder="Chỉ nhập số, ví dụ: 24"
				error="Diện tích phải lớn hơn 0"
				icon="trung"
			/>
			<TextField label="Số điện thoại" prefix="+84" placeholder="912 345 678" inputmode="tel" />
			<ChatComposer bind:value={chat} />
			<p class="type-caption m-0 text-ink-2">Chat composer: chụp ảnh · nhập · giọng nói · gửi. Không tự bật bàn phím.</p>
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Chip &amp; trạng thái" />
		<Card class="flex flex-col gap-4">
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Chip lọc 44px</span>
				<div class="flex flex-wrap gap-2.5">
					<Chip variant="filter" selected={filter === 'rau-la'} onclick={() => (filter = 'rau-la')}>Rau ăn lá</Chip>
					<Chip variant="filter" selected={filter === 'rau-qua'} onclick={() => (filter = 'rau-qua')}>Rau ăn quả</Chip>
					<Chip variant="filter" selected={filter === 'gia-vi'} onclick={() => (filter = 'gia-vi')}>Gia vị</Chip>
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Câu hỏi gợi ý cho AI</span>
				<div class="flex flex-wrap gap-2">
					<Chip variant="suggestion">Rau cải đã ăn được chưa?</Chip>
					<Chip variant="suggestion">Bón NPK lúc này được không?</Chip>
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Chip chọn cây trồng 48px</span>
				<div class="flex flex-wrap gap-2">
					<Chip variant="option" icon="leaf" selected={crop === 'cai-ngot'} onclick={() => (crop = 'cai-ngot')}>Cải ngọt</Chip>
					<Chip variant="option" icon="trong-trot" selected={crop === 'ca-chua'} onclick={() => (crop = 'ca-chua')}>Cà chua</Chip>
					<Chip variant="option" icon="leaf" selected={crop === 'rau-muong'} onclick={() => (crop = 'rau-muong')}>Rau muống</Chip>
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Chip lọc lĩnh vực 40px</span>
				<div class="flex flex-wrap gap-2">
					<Chip variant="domain" icon="trong-trot" count={6} selected={domain === 'trong-trot'} onclick={() => (domain = 'trong-trot')}>Trồng trọt</Chip>
					<Chip variant="domain" icon="ga" count={3} selected={domain === 'chan-nuoi'} onclick={() => (domain = 'chan-nuoi')}>Chăn nuôi</Chip>
					<Chip variant="domain" icon="ca" count={2} selected={domain === 'thuy-san'} onclick={() => (domain = 'thuy-san')}>Thủy sản</Chip>
				</div>
			</div>
			<div class="flex flex-col gap-2">
				<span class="type-caption text-ink-2">Badge trạng thái · luôn icon + chữ</span>
				<div class="flex flex-wrap gap-2.5">
					<Badge tone="safe">An toàn</Badge>
					<Badge tone="warn">Chú ý</Badge>
					<Badge tone="danger">Không nên</Badge>
					<Badge tone="info">Thông tin</Badge>
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<Badge tone="warn" compact>Nhóm độc II</Badge>
					<Badge tone="info" compact icon="chat">AI đề xuất</Badge>
					<TrendBadge direction="up" value="1.200" />
					<TrendBadge direction="down" value="600" />
				</div>
			</div>
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Header &amp; điều hướng" />
		<div class="flex flex-col gap-3">
			<div class="relative h-[236px] w-full max-w-[390px] overflow-hidden rounded-card border border-divider bg-white">
				<HeaderLandscape class="absolute top-0 left-0 h-[200px] w-full" />
				<div class="absolute top-[55px] right-3.5 left-3.5 flex items-center justify-between">
					<IconButton label="Mở menu" icon="menu" variant="floating" />
					<img
						src={asset('logo-nomogreen-wordmark.webp')}
						alt="NomoGreen"
						width="167"
						height="30"
						class="block h-[30px] w-[167px]"
					/>
					<IconButton label="Thông báo" variant="floating" onclick={() => (toastOpen = true)}>
						<Icon name="thong-bao" size={22} strokeWidth={1.75} />
						<span class="absolute top-[9px] right-[11px] size-2 rounded-pill border-[1.5px] border-white bg-red-500"></span>
					</IconButton>
				</div>
				<div class="absolute top-[172px] right-6 left-6">
					<SearchField />
				</div>
			</div>

			<div class="overflow-hidden rounded-card border border-divider">
				<PageHeader title="Nhật ký trang trại" actionIcon="plus" actionLabel="Thêm ghi chú" />
				<div class="bg-white p-4">
					<p class="type-body m-0 text-ink-2">Header màn con: nền header-bg, nút tròn 44px, tiêu đề 18/600 căn giữa.</p>
				</div>
			</div>

			<div class="overflow-hidden rounded-card border border-divider bg-surface-board pt-8">
				<BottomNav fixed={false} active={navActive} onNavigate={(value) => (navActive = value)} />
			</div>
		</div>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Segmented &amp; thẻ" />
		<Card class="flex flex-col gap-4">
			<SegmentedTabs items={segments} bind:value={segment} ariaLabel="Trang trại" />
			<div class="flex flex-col gap-1">
				<span class="type-caption text-ink-2">Đang xem: {segments.find((item) => item.value === segment)?.label}</span>
				<SectionHeader title="Giá cả thị trường" actionLabel="Tất cả" onAction={() => {}} />
			</div>
			<Card tone="soft" class="flex flex-col gap-2.5">
				<div class="flex items-center justify-between gap-3">
					<div class="flex items-center gap-2.5">
						<Icon name="leaf" size={24} strokeWidth={1.5} class="text-green-action" />
						<span class="text-18 font-medium">Cải ngọt</span>
					</div>
					<TrendBadge direction="up" value="1.000" />
				</div>
				<div class="flex items-center justify-between gap-3">
					<span class="type-metric">14.000 vnđ</span>
					<Badge tone="safe" compact>An toàn</Badge>
				</div>
				<div class="flex items-center justify-between type-body">
					<TextLink href="#mau">Chợ Long Biên</TextLink>
					<span class="text-ink-2">Hà Nội</span>
				</div>
			</Card>
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Trạng thái rỗng · tải · lỗi" />
		<div class="flex flex-col gap-3">
			<EmptyState
				title="Trang trại chưa có cây nào"
				actionLabel="Thêm cây đầu tiên"
				onAction={() => (sheetOpen = true)}
			/>
			<SkeletonRow />
			<ErrorState onAction={() => (toastOpen = true)} />
		</div>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="AI &amp; an toàn" />
		<div class="flex flex-col gap-3">
			<VerdictCard
				tone="safe"
				label="An toàn"
				context="Trước thu hoạch · Cải ngọt luống 2"
				verdict="Cải ngọt đã an toàn để cả nhà ăn từ hôm nay."
				criteria={[
					{ state: 'pass', text: 'Đã qua 7 ngày cách ly Abamectin 1.8EC (phun 08/12)' },
					{ state: 'pass', text: 'Không phun hay bón thêm hóa chất sau đó' },
					{ state: 'warn', text: 'Rửa dưới vòi nước chảy 2–3 lần trước khi nấu' }
				]}
				ctaLabel="Ghi nhận thu hoạch"
				onCta={() => (toastOpen = true)}
			/>
			<VerdictCard
				tone="warn"
				label="Cần chú ý"
				context="Trước khi bón · NPK 16-16-8"
				verdict="Bón được, nhưng giảm còn 70% liều và lùi 2 ngày."
				criteria={[
					{ state: 'pass', text: 'Đúng loại phân cho cải 3 tuần tuổi' },
					{ state: 'warn', text: 'Đất còn ẩm sau mưa, phân dễ trôi' },
					{ state: 'warn', text: 'Lần bón trước mới cách 5 ngày' }
				]}
				ctaLabel="Nhắc tôi bón ngày 17/12"
				onCta={() => (confirmOpen = true)}
			/>
			<VerdictCard
				tone="danger"
				label="Không nên"
				context="Trước khi phun · Mancozeb 80WP"
				verdict="Không phun Mancozeb lên dâu tây lúc này."
				criteria={[
					{ state: 'fail', text: 'Còn 4 ngày đến thu hoạch, thuốc cần cách ly 7 ngày' },
					{ state: 'fail', text: 'Dự báo mưa lúc 15:00 chiều nay' },
					{ state: 'pass', text: 'Đúng thuốc cho bệnh đốm lá' }
				]}
				ctaLabel="Xem cách xử lý sinh học"
			/>
		</div>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Đếm ngược cách ly" />
		<Card class="flex flex-wrap items-start justify-around gap-5">
			<CountdownRing remaining={6} total={7} note="Dâu tây · phun 14/12" />
			<CountdownRing remaining={3} total={7} note="Rau muống · phun 11/12" />
			<CountdownRing remaining={0} total={7} note="Cải ngọt · phun 08/12" />
			<div class="flex items-center gap-4">
				<CountdownRing remaining={2} total={5} size="sm" warnTone="orange" statusLabels={['Chưa xuất bán', 'Sắp xuất bán', 'Xuất bán được']} note="Đàn gà 2 · ngưng thuốc" />
			</div>
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Truy xuất nguồn gốc" />
		<Card class="flex flex-col gap-4">
			<Timeline items={timelineItems} />
		</Card>
	</section>

	<section class="flex flex-col gap-3">
		<SectionHeader title="Overlays &amp; toast" />
		<Card class="flex flex-wrap items-center gap-2.5">
			<Button variant="tonal-green" size="m" onclick={() => (sheetOpen = true)}>Mở bottom sheet</Button>
			<Button variant="tonal-blue" size="m" onclick={() => (confirmOpen = true)}>Mở hộp thoại</Button>
			<Button variant="tonal-green" size="m" onclick={() => (toastOpen = true)}>Hiện toast</Button>
		</Card>
		<Card class="flex items-center gap-3">
			<PotPlant size={72} class="size-[72px] shrink-0" />
			<p class="type-body m-0 text-ink-2">
				Minh họa chậu cây dùng cho AI hero, empty state và onboarding; phiên bản 72px dùng trong thẻ trạng thái rỗng.
			</p>
		</Card>
	</section>

	{#await import('./component-gallery.svelte')}
		<p class="m-0 type-caption text-ink-2" role="status">Đang tải bộ component…</p>
	{:then module}
		{@const ComponentGallery = module.default}
		<ComponentGallery />
	{/await}

	<footer class="flex flex-col gap-1 border-t border-line pt-4">
		<span class="type-caption text-ink-2">
			Tokens sinh từ <code class="font-mono">packages/pwa/DESIGN.md</code> · Tailwind CSS v4 + bits-ui + Svelte 5 runes.
		</span>
		<span class="type-caption text-ink-2">
			Chữ nhỏ nhất 12px · vùng chạm ≥ 44px · chế độ “Chữ lớn” nhân toàn bộ thang chữ ×1,15.
		</span>
	</footer>
</div>

<BottomSheet bind:open={sheetOpen} title="Ghi lại việc vừa làm">
	<button type="button" class="flex min-h-[60px] items-center gap-3.5 border-b border-line-soft bg-transparent text-left" onclick={() => (sheetOpen = false)}>
		<span class="flex size-11 shrink-0 items-center justify-center rounded-block-sm border border-blue-200 bg-blue-50 text-blue-600">
			<Icon name="tuoi" size={22} strokeWidth={1.5} />
		</span>
		<span class="flex-1 text-16">Tưới nước</span>
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="text-ink-2" />
	</button>
	<button type="button" class="flex min-h-[60px] items-center gap-3.5 border-b border-line-soft bg-transparent text-left" onclick={() => (sheetOpen = false)}>
		<span class="flex size-11 shrink-0 items-center justify-center rounded-block-sm border border-mint-200 bg-mint-50 text-green-action">
			<Icon name="thuc-an" size={22} strokeWidth={1.5} />
		</span>
		<span class="flex-1 text-16">Bón phân</span>
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="text-ink-2" />
	</button>
	<button type="button" class="flex min-h-[60px] items-center gap-3.5 bg-transparent text-left" onclick={() => (sheetOpen = false)}>
		<span class="flex size-11 shrink-0 items-center justify-center rounded-block-sm border border-orange-border bg-yellow-50 text-orange-ink">
			<Icon name="alert-dot" size={22} strokeWidth={1.5} />
		</span>
		<span class="flex-1 text-16">Phun thuốc</span>
		<Icon name="chevron-right" size={18} strokeWidth={1.75} class="text-ink-2" />
	</button>
</BottomSheet>

<ConfirmDialog
	bind:open={confirmOpen}
	title="Ghi nhận đã phun thuốc?"
	description="Luống cải ngọt sẽ khóa thu hoạch 7 ngày, đến hết 22/12."
	cancelLabel="Để sau"
	confirmLabel="Xác nhận"
	onConfirm={() => {
		confirmOpen = false;
		toastOpen = true;
	}}
/>

{#if toastOpen}
	<Toast
		bind:open={toastOpen}
		message="Đã lưu vào nhật ký"
		actionLabel="Hoàn tác"
		duration={6000}
	/>
{/if}
