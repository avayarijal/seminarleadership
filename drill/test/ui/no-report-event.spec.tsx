import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_EVENT_TYPES } from '../../src/events';

/**
 * §10.5: "There is deliberately no event announcing a report is ready. Reports are
 * fetched on reports_released only, which removes any path to an early render (G3)."
 *
 * A grep is the right shape of test here: the guarantee is an absence, and an absence
 * cannot be asserted by exercising behaviour. Lives in the Node-side project because it
 * reads the tree off disk.
 */
const SRC = resolve(import.meta.dirname, '../../src');
const FORBIDDEN = /report_available|report_ready|reportReady|audit_complete|report_generated|report_is_ready/i;

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });

describe('no event announces that a report is ready (G3)', () => {
  it('has an actual tree to search, so the assertion is not vacuous', () => {
    const files = walk(SRC);
    expect(files.length).toBeGreaterThan(20);
    expect(files.some((file) => file.endsWith('events.ts'))).toBe(true);
  });

  it('contains no such event name anywhere in src/', () => {
    const offenders = walk(SRC)
      .filter((file) => FORBIDDEN.test(readFileSync(file, 'utf8')))
      .map((file) => file.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });

  it('keeps the event list closed at seven', () => {
    expect([...ALL_EVENT_TYPES].sort()).toEqual(
      [
        'coach_budget_changed',
        'flags_changed',
        'phase_changed',
        'reports_released',
        'round_started',
        'submission_count_changed',
        'trio_enrolled',
      ].sort(),
    );
  });
});
