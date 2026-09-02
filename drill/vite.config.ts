import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Two bundles from one repository (§12, D5).
 *
 * participant/ and console/ are separate Rollup entries with no shared entry point, so
 * the console bundle contains no code path capable of rendering a flag, a score or an
 * answer (G8). That is enforced by the build, not by discipline: the modules are simply
 * not in the console graph, so an accidental import would have to be written by hand and
 * would show up as a new chunk.
 *
 * Output goes to drill/public/, which the Worker serves through its ASSETS binding.
 */
export default defineConfig({
  root: resolve(import.meta.dirname, 'src/client'),
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, 'public'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        participant: resolve(import.meta.dirname, 'src/client/participant/index.html'),
        console: resolve(import.meta.dirname, 'src/client/console/index.html'),
      },
    },
  },
});
