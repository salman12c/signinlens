import { defineConfig } from 'vitest/config';

/** Opt-in stress test: `pnpm stress` (generates a 500k-row export first). */
export default defineConfig({
  test: {
    include: ['src/core/**/*.stress.ts'],
    environment: 'node',
    testTimeout: 600_000,
  },
});
