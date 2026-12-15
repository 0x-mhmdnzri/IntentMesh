import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // Starts anvil and an embedded Postgres per file.
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
