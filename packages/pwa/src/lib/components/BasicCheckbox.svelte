<script lang="ts">
	interface Props {
		checked?: boolean;
		label: string;
		size?: number;
		onchange?: () => void;
	}

	let { checked = $bindable(false), label, size = 20, onchange }: Props = $props();
</script>

<label
	style="position:relative;display:inline-flex;flex:0 0 auto;width:{size}px;height:{size}px;margin-top:1px;cursor:pointer;"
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
		style="width:{size}px;height:{size}px;box-sizing:border-box;border-radius:6px;display:flex;align-items:center;justify-content:center;{checked
			? 'background:#2E9E47;border:none;'
			: 'background:#FFFFFF;border:1.5px solid #DCE6DF;'}"
	>
		{#if checked}
			<svg
				width={Math.round(size * 0.68)}
				height={Math.round(size * 0.68)}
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
