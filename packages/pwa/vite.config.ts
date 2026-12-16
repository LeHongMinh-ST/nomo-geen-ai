import adapter from '@sveltejs/adapter-static';
import tailwindcss from '@tailwindcss/vite';
import { withPwa } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		withPwa(
			{
				compilerOptions: {
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
				},
				adapter: adapter({
					fallback: 'index.html',
				}),
			},
			{
				registerType: 'autoUpdate',
				injectRegister: false,
				kit: {
					adapterFallback: 'index.html',
					spa: true,
				},
				manifest: {
					id: '/',
					name: 'NomoGreen AI',
					short_name: 'NomoGreen',
					description: 'Hỗ trợ sản xuất nông nghiệp cho nông dân Việt Nam',
					lang: 'vi',
					start_url: '/',
					scope: '/',
					display: 'standalone',
					display_override: ['standalone', 'minimal-ui'],
					orientation: 'portrait-primary',
					background_color: '#FFFFFF',
					theme_color: '#E8F1EB',
					icons: [
						{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
						{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
						{
							src: '/icon-512-maskable.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'maskable',
						},
						{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
					],
				},
				generateSW: {
					globPatterns: ['client/**/*.{js,css,ico,png,svg,webp,woff2,webmanifest}'],
					modifyURLPrefix: {},
				},
			},
		),
	],
});
