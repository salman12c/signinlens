/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { cspPlugin } from './vite/csp-plugin.ts';
import { datasetsPlugin } from './vite/datasets-plugin.ts';
import { mapPlugin } from './vite/map-plugin.ts';
import { resolveBuildInfo, resolveEdition } from './vite/build-info.ts';

export default defineConfig(({ mode }) => {
  const edition = resolveEdition(mode);
  const info = resolveBuildInfo(edition);

  return {
    plugins: [datasetsPlugin(edition), mapPlugin(), svelte(), viteSingleFile(), cspPlugin()],
    define: {
      // Replaced with literals at build time, so `if (EDITION === 'full')` branches are
      // removed entirely from the lite bundle (see src/edition.ts).
      __SIL_EDITION__: JSON.stringify(edition),
      __SIL_BUILD_INFO__: JSON.stringify(info),
    },
    worker: {
      format: 'iife',
      // Worker bundles don't inherit the main plugin list.
      plugins: () => [datasetsPlugin(edition)],
    },
    build: {
      outDir: `dist/${edition}`,
      emptyOutDir: true,
      target: 'es2022',
      // No sourcemaps: the shipped artefact is a single, auditable HTML file.
      sourcemap: false,
      modulePreload: false,
    },
    test: {
      include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'vite/**/*.test.ts'],
      environment: 'node',
    },
  };
});
