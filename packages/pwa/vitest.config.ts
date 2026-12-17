import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte({ configFile: false, compilerOptions: { runes: true } }), svelteTesting()],
	resolve: {
		alias: [
			{ find: '#lib', replacement: fileURLToPath(new URL('./src/lib', import.meta.url)) },
			{
				find: /^\$app\/env\/public$/,
				replacement: fileURLToPath(
					new URL('./tests/unit-mocks/app-env-public.ts', import.meta.url),
				),
			},
			{
				find: /^\$app\/env$/,
				replacement: fileURLToPath(new URL('./tests/unit-mocks/app-env.ts', import.meta.url)),
			},
			{
				find: /^\$app\/navigation$/,
				replacement: fileURLToPath(
					new URL('./tests/unit-mocks/app-navigation.ts', import.meta.url),
				),
			},
			{
				find: /^\$app\/paths$/,
				replacement: fileURLToPath(new URL('./tests/unit-mocks/app-paths.ts', import.meta.url)),
			},
			{
				find: /^\$app\/state$/,
				replacement: fileURLToPath(new URL('./tests/unit-mocks/app-state.ts', import.meta.url)),
			},
		],
	},
	test: {
		environment: 'jsdom',
		include: ['src/**/*.{test,spec}.ts'],
		exclude: ['tests/e2e/**', 'node_modules/**'],
	},
});
