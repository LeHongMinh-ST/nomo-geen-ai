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
		'Sổ tay trồng trọt, chăn nuôi và bữa ăn gia đình. Bản demo PWA với Design System v2.',
	metaDescription:
		'NomoGreen giúp ghi chép việc trồng trọt, chăn nuôi và gợi ý bữa ăn gia đình, chạy như ứng dụng PWA.',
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
