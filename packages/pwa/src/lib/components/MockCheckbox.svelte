<script lang="ts">
	interface Props {
		checked?: boolean;
		label: string;
		onchange?: () => void;
	}

	let { checked = $bindable(false), label, onchange }: Props = $props();
</script>

<label
	style="position:relative;display:inline-flex;flex:0 0 auto;width:20px;height:20px;margin-top:1px;cursor:pointer;"
>
	<input
		type="checkbox"
		bind:checked
		aria-label={label}
		{onchange}
		style="position:absolute;inset:0;z-index:1;width:100%;height:100%;margin:0;opacity:0;cursor:pointer;"
	/>
	<span
		aria-hidden="true"
		style="width:20px;height:20px;box-sizing:border-box;border-radius:6px;display:flex;align-items:center;justify-content:center;{checked
			? 'background:rgb(63,125,58);border:none;'
			: 'background:rgb(255,255,255);border:1.5px solid rgb(207,224,200);'}"
	>
		{#if checked}
			<svg
				width="13"
				height="13"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#FFFFFF"
				stroke-width="3"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M5 12l5 5L20 7"></path>
			</svg>
		{/if}
	</span>
</label>
