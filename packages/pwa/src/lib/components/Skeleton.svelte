<script lang="ts">
	import { cn } from '#lib/utils/cn';

	interface Props {
		class?: string;
	}
	let { class: className = '' }: Props = $props();
</script>

<span aria-hidden="true" class={cn('block rounded-pill bg-surface-fill', className)}></span>
