import { defineConfig } from 'vitest/config';
import { datasetsPlugin } from './vite/datasets-plugin.ts';

/** Opt-in stress test: `pnpm stress` (generates a 500k-row export first). */
export default defineConfig({
  plugins: [datasetsPlugin('full')],
  define: { __SIL_EDITION__: JSON.stringify('full') },
  test: {
    include: ['src/core/**/*.stress.ts'],
    environment: 'node',
    testTimeout: 600_000,
  },
});
