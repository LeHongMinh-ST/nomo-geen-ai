import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    exclude: ['node_modules', 'dist'],
    // Full-application Postgres integration specs exercise several HTTP flows.
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
