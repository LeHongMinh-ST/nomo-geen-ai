import adapter from '@sveltejs/adapter-static';
import tailwindcss from '@tailwindcss/vite';
import { withPwa } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';

export default defineConfig({
	// Root .env is shared with the server and Docker Postgres.
	envDir: '../..',
	plugins: [
		tailwindcss(),
		withPwa(
			{
				compilerOptions: {
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
				},
				adapter: adapter({
					// SvelteKit khuyến nghị tránh fallback index.html để không xung đột khi prerender.
					fallback: '200.html',
				}),
				// Root .env is shared with the API and Docker Postgres.
				env: { dir: '../..' },
				// PWA service worker is built by VitePWA (buildSW), not SvelteKit.
				files: { serviceWorker: 'src/sveltekit-service-worker-disabled' },
			},
			{
				registerType: 'autoUpdate',
				injectRegister: false,
				strategies: 'buildSW',
				filename: 'sw.js',
				kit: {
					adapterFallback: '200.html',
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
					theme_color: '#EEF7FC',
					icons: [
						{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
						{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
						{
							src: '/icon-512-maskable.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'maskable',
						},
					],
				},
				buildSW: {
					swSrc: 'src/service-worker.ts',
					globPatterns: ['client/**/*.{js,css,ico,png,svg,webp,woff2,webmanifest}'],
					// Admin font stays off the farmer app's precache list.
					globIgnores: ['client/fonts/be-vietnam-pro/**', 'fonts/be-vietnam-pro/**'],
					// SPA has no prerendered pages; the SvelteKit adapter still adds the glob.
					globStrict: false,
				},
			},
		),
	],
});
