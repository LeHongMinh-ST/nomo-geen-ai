/**
 * Copy and routes for the home feature.
 * UI copy is Vietnamese; identifiers and comments stay English.
 */
export const homeRoutes = {
	designSystem: '/design-system',
} as const;

export const homeCopy = {
	title: 'NomoGreen AI',
	logoAlt: 'NomoGreen',
	description:
		'Trợ lý AI cho vườn, chuồng, ao và sức khỏe gia đình — nền tảng PWA đã sẵn sàng với Design System v2.',
	metaDescription:
		'NomoGreen AI — trợ lý AI cho vườn, chuồng, ao và sức khỏe gia đình, hoạt động như ứng dụng PWA.',
	setupTitle: 'Nền tảng đã thiết lập',
	readyBadge: 'Sẵn sàng',
	techStack: [
		'Svelte 5 · SvelteKit SPA',
		'Tailwind CSS v4',
		'bits-ui · icons SVG',
		'Dexie · TanStack Query',
		'Be Vietnam Pro self-host',
		'Web Vitals · PWA',
	] as const,
	actions: {
		viewDesignSystem: 'Xem Design System',
		viewDesignSystemHint: 'Màu, chữ, component & mẫu AI',
		installApp: 'Cài ứng dụng',
	},
	iosInstallHint: 'Trên iPhone: chọn Chia sẻ → “Thêm vào MH chính”.',
} as const;
