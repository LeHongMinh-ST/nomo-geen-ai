<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';

	interface Props {
		open?: boolean;
		question?: string;
		onChoose?: (choice: 'ask' | 'record') => void;
		oncancel?: () => void;
	}

	let {
		open = $bindable(false),
		question = 'Bạn muốn hỏi tư vấn hay ghi vào trang trại ạ?',
		onChoose,
		oncancel
	}: Props = $props();

	function choose(choice: 'ask' | 'record') {
		onChoose?.(choice);
		open = false;
	}
</script>

<BottomSheet bind:open title="Bạn muốn làm gì?" description={question}>
	<div class="mt-2 flex flex-col gap-2.5">
		<Button variant="primary" size="l" full onclick={() => choose('record')}>
			<Icon name="nhat-ky" size={22} strokeWidth={1.75} />
			Ghi vào trang trại
		</Button>
		<Button variant="tonal-blue" size="l" full onclick={() => choose('ask')}>
			<Icon name="chat" size={22} strokeWidth={1.75} />
			Hỏi tư vấn
		</Button>
		<Button
			variant="tonal-green"
			size="dialog"
			full
			onclick={() => {
				open = false;
				oncancel?.();
			}}
		>
			Hủy
		</Button>
	</div>
</BottomSheet>
