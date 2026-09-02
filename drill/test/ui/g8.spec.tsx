import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';

/**
 * G8 — the console bundle contains no code path capable of rendering flags, scores or
 * answers, "enforced by the bundle split: the code is not present, so an accidental
 * import is impossible".
 *
 * This asserts the structure, not the vocabulary. Grepping the built bundle for words
 * like "flag" or "score" would pass today and start failing in Phase 7, when the console
 * legitimately renders "7 of 9 flags submitted" — and the reflex then would be to relax
 * the test, which is exactly backwards. So instead: walk the console entry's import
 * graph and assert that nothing in it comes from participant/.
 */

const CLIENT = resolve(import.meta.dirname, '../../src/client');
const CONSOLE_ENTRY = resolve(CLIENT, 'console/main.tsx');
const PARTICIPANT_DIR = resolve(CLIENT, 'participant');
const CONSOLE_DIR = resolve(CLIENT, 'console');
const SHARED_DIR = resolve(CLIENT, 'shared');

const SPECIFIER = /(?:^|[\s;{])(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;

/** Resolves a relative specifier the way the bundler would: extensions, then index. */
const resolveLocal = (fromFile: string, specifier: string): string | null => {
  if (!specifier.startsWith('.')) return null; // bare specifier — react, etc.
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, 'index.ts'),
    resolve(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
};

/** Every local module reachable from `entry`, entry included. */
const importGraph = (entry: string): Set<string> => {
  const seen = new Set<string>();
  const queue = [entry];

  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);

    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(SPECIFIER)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (!specifier) continue;
      const resolved = resolveLocal(file, specifier);
      if (resolved && !seen.has(resolved)) queue.push(resolved);
    }
  }

  return seen;
};

const isUnder = (file: string, directory: string): boolean =>
  file === directory || file.startsWith(directory + sep);

describe('G8 — the console bundle cannot reach participant code', () => {
  it('has an entry to walk, so the assertion below is not vacuous', () => {
    expect(existsSync(CONSOLE_ENTRY)).toBe(true);
    expect(importGraph(CONSOLE_ENTRY).has(CONSOLE_ENTRY)).toBe(true);
  });

  it('imports nothing from participant/, however many hops away', () => {
    const graph = [...importGraph(CONSOLE_ENTRY)];
    const leaked = graph.filter((file) => isUnder(file, PARTICIPANT_DIR));

    expect(
      leaked.map((file) => relative(CLIENT, file)),
      'console bundle reached participant modules',
    ).toEqual([]);
  });

  it('stays inside console/ and shared/, so a new directory cannot creep in', () => {
    // Stronger than "not participant": an allowlist. Anything shared with the
    // participant bundle has to be code that is safe on a projector, and putting it in
    // shared/ is the deliberate act that says so.
    const outside = [...importGraph(CONSOLE_ENTRY)].filter(
      (file) => !isUnder(file, CONSOLE_DIR) && !isUnder(file, SHARED_DIR),
    );
    expect(outside.map((file) => relative(CLIENT, file))).toEqual([]);
  });

  it('detects a cross-import at any depth, not only a direct one', () => {
    // Proves the walk is transitive: the participant entry reaches its own lib and
    // screens through several hops, and the same walk finds them.
    const participantGraph = importGraph(resolve(PARTICIPANT_DIR, 'main.tsx'));
    const reached = [...participantGraph].filter((file) => isUnder(file, PARTICIPANT_DIR));

    expect(reached.length).toBeGreaterThan(6);
    expect(reached.some((file) => file.endsWith(`lib${sep}guard.ts`))).toBe(true);
    expect(reached.some((file) => file.endsWith(`screens${sep}drill${sep}Drill.tsx`))).toBe(true);
  });
});
