<script lang="ts">
	import { ButtonLink, Card, Icon, StatusEdge } from '#lib/components';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	const isNotFound = $derived(page.status === 404);
	const title = $derived(isNotFound ? 'Không tìm thấy trang' : 'Có lỗi xảy ra');
	const message = $derived(
		isNotFound
			? 'Đường dẫn này không còn hoặc chưa được tạo. Bạn quay lại trang chủ để tiếp tục.'
			: 'Ứng dụng gặp sự cố khi tải trang. Vui lòng thử lại hoặc quay lại trang chủ.'
	);
</script>

<svelte:head>
	<title>{title} — NomoGreen AI</title>
	<meta name="description" content={title} />
</svelte:head>

<StatusEdge color="#FFFFFF" />
<div class="app-frame flex min-h-dvh flex-col items-center justify-center bg-surface-board px-4">
	<main class="w-full max-w-[390px]">
		<Card
			class="flex flex-col items-center gap-4 rounded-[22px] border-0 text-center"
			style="box-shadow: 0 1px 2px rgba(16,38,26,0.05), 0 6px 18px rgba(16,38,26,0.07)"
		>
			<span
				class="flex size-16 items-center justify-center rounded-pill bg-white shadow-inset-ring"
			>
				<Icon name="thong-bao" size={30} strokeWidth={1.5} class="text-green-700" />
			</span>
			<div class="flex flex-col gap-1.5">
				<p class="type-caption m-0 font-medium text-ink-2">Lỗi {page.status}</p>
				<h1 class="type-title m-0 text-ink">{title}</h1>
				<p class="type-body m-0 text-ink-2">{message}</p>
			</div>
			<ButtonLink variant="primary" size="l" full href={resolve('/')}>
				<Icon name="nhan-dien" size={24} strokeWidth={1.75} />
				Về trang chủ
			</ButtonLink>
		</Card>
	</main>
</div>
