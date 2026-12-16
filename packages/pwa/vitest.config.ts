import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte({ configFile: false, compilerOptions: { runes: true } }), svelteTesting()],
	resolve: {
		alias: {
			'#lib': fileURLToPath(new URL('./src/lib', import.meta.url)),
			'#features': fileURLToPath(new URL('./src/features', import.meta.url)),
			'#kernel': fileURLToPath(new URL('./src/kernel', import.meta.url))
		}
	},
	test: {
		environment: 'jsdom',
		include: ['src/**/*.{test,spec}.ts'],
		exclude: ['tests/e2e/**', 'node_modules/**']
	}
});
