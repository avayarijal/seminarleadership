import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { cloudflareTest } from '@cloudflare/vitest-pool-workers';

/**
 * Two test projects, because the two halves of this system run in genuinely different
 * places.
 *
 * - worker: the Durable Object, the API and the pure client modules, running inside the
 *   real Workers runtime against real SQLite and a real alarm scheduler.
 * - ui: the participant screens, running in jsdom, because a React component needs a DOM
 *   and the Workers runtime does not have one.
 */
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
        test: {
          name: 'worker',
          include: ['test/**/*.spec.ts'],
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'ui',
          include: ['test/ui/**/*.spec.tsx'],
          environment: 'jsdom',
          setupFiles: ['./test/ui/setup.ts'],
        },
      },
    ],
  },
});
