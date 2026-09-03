import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * G5 — the clock is server-authoritative. "Devices receive an absolute end time and
 * render the difference."
 *
 * The behavioural half is already covered: test/ui/drill.spec.tsx and
 * test/ui/console.spec.tsx both fast-forward the system clock without firing ticks and
 * assert the countdown jumps to the right value, which a local counter could not do.
 *
 * This is the structural half. A monotonic timer held as truth is a specific mistake —
 * `setNow(previous => previous + 250)` instead of `setNow(Date.now())` — and it is
 * invisible until a phone sleeps in a room. So: no countdown component may accumulate.
 */
const CLIENT = resolve(import.meta.dirname, '../../src/client');

const COUNTDOWN_COMPONENTS = [
  'participant/screens/drill/StatusRow.tsx',
  'console/screens/Live.tsx',
];

const ACCUMULATOR = /set\w*\(\s*\(?\s*\w+\s*\)?\s*=>\s*\w+\s*[+-]/;

describe('G5 — no client holds a monotonic timer as truth', () => {
  it('reads the wall clock on every tick, and accumulates nothing', () => {
    for (const file of COUNTDOWN_COMPONENTS) {
      const source = readFileSync(resolve(CLIENT, file), 'utf8');

      // Non-vacuous: this really is a file with a ticking countdown in it.
      expect(source, file).toContain('setInterval');
      expect(source, file).toContain('Date.now()');

      // The tick sets the current time; it never advances a stored one.
      expect(source.match(ACCUMULATOR), `${file} advances a stored time`).toBeNull();
    }
  });

  it('formats from endsAt and a supplied now, never from internal state', () => {
    for (const file of ['participant/lib/drill.ts', 'console/lib/entry.ts']) {
      const source = readFileSync(resolve(CLIENT, file), 'utf8');
      expect(source, file).toContain('formatRemaining = (endsAt: number | null, now: number)');
      expect(source, file).toContain('isUrgent = (startedAt: number | null, endsAt: number | null, now: number)');
    }
  });
});
