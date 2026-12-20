<script lang="ts">
	export type NgIconName =
		| 'pin'
		| 'bell'
		| 'alert'
		| 'camera'
		| 'home'
		| 'mic'
		| 'folder'
		| 'chevron-left'
		| 'chevron-right'
		| 'eye'
		| 'check'
		| 'sparkle'
		| 'save'
		| 'play'
		| 'pause'
		| 'x'
		| 'keyboard'
		| 'scan-corners'
		| 'edit'
		| 'flask'
		| 'sprout'
		| 'drop'
		| 'flash'
		| 'clock';

	interface Props {
		name: NgIconName;
		size?: number;
		stroke?: string;
		strokeWidth?: number;
		fill?: string;
		class?: string;
		label?: string;
	}

	let {
		name,
		size = 24,
		stroke = 'currentColor',
		strokeWidth = 2,
		fill = 'none',
		class: className = '',
		label,
	}: Props = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	{fill}
	stroke={fill === 'none' ? stroke : 'none'}
	stroke-width={strokeWidth}
	stroke-linecap="round"
	stroke-linejoin="round"
	class={className}
	aria-hidden={label ? undefined : 'true'}
	aria-label={label}
	role={label ? 'img' : undefined}
>
	{#if name === 'pin'}
		<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
		<circle cx="12" cy="9.5" r="2.5" />
	{:else if name === 'bell'}
		<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
		<path d="M13.7 21a2 2 0 0 1-3.4 0" />
	{:else if name === 'alert'}
		<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
		<path d="M12 9v4M12 17h.01" />
	{:else if name === 'camera'}
		<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
		<circle cx="12" cy="13" r="4" />
	{:else if name === 'home'}
		<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
	{:else if name === 'mic'}
		<rect x="9" y="2" width="6" height="12" rx="3" />
		<path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
	{:else if name === 'folder'}
		<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
	{:else if name === 'chevron-left'}
		<path d="M15 18l-6-6 6-6" />
	{:else if name === 'chevron-right'}
		<path d="M9 18l6-6-6-6" />
	{:else if name === 'eye'}
		<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
		<circle cx="12" cy="12" r="3" />
	{:else if name === 'check'}
		<path d="M5 12l5 5L20 7" />
	{:else if name === 'sparkle'}
		<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
	{:else if name === 'save'}
		<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
		<path d="M17 21v-8H7v8M7 3v5h8" />
	{:else if name === 'play'}
		<path d="M6 4l14 8-14 8z" />
	{:else if name === 'pause'}
		<rect x="5" y="3" width="5" height="18" rx="1.5" />
		<rect x="14" y="3" width="5" height="18" rx="1.5" />
	{:else if name === 'x'}
		<path d="M18 6L6 18M6 6l12 12" />
	{:else if name === 'keyboard'}
		<rect x="2" y="6" width="20" height="12" rx="2" />
		<path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
	{:else if name === 'scan-corners'}
		<path
			d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"
		/>
	{:else if name === 'edit'}
		<path d="M12 20h9" />
		<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
	{:else if name === 'flask'}
		<path d="M7 4h6v5l3 3v8H4v-8l3-3z" />
	{:else if name === 'sprout'}
		<path d="M12 22V12M12 12C12 7 8 4 4 4c0 5 3 8 8 8zM12 12c0-5 4-8 8-8 0 5-3 8-8 8z" />
	{:else if name === 'drop'}
		<path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z" />
	{:else if name === 'flash'}
		<path d="M13 2L3 14h9l-1 8 10-12h-9z" />
	{:else if name === 'clock'}
		<circle cx="12" cy="12" r="9" />
		<path d="M12 7v5l3 2" />
	{/if}
</svg>
