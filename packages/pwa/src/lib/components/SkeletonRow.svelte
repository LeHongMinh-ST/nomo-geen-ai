<script lang="ts">
	import Skeleton from './Skeleton.svelte';
</script>

<div
	role="status"
	aria-label="Đang tải"
	class="flex items-center gap-3 rounded-card border-[1.5px] border-line bg-white p-3"
>
	<Skeleton class="size-20 shrink-0 rounded-thumb" />
	<div class="flex min-w-0 flex-1 flex-col gap-2.5">
		<Skeleton class="h-3.5 w-3/4" />
		<Skeleton class="h-3 w-[92%] bg-surface-skeleton" />
		<Skeleton class="h-3 w-1/2 bg-surface-skeleton" />
	</div>
</div>
