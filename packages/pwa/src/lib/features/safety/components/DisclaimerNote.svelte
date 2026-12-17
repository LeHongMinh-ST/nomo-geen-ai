<script lang="ts">
	import { cn } from '#lib/utils/cn';
	import { safetyCopy } from '../constants';

	interface Props {
		text?: string;
		class?: string;
	}

	let { text, class: className = '' }: Props = $props();
</script>

<p
	role="note"
	class={cn('m-0 text-center type-caption text-ink-2', className)}
>
	{text ?? safetyCopy.disclaimer.default}
</p>
