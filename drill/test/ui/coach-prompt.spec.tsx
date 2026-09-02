import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { COACH_SYSTEM_PROMPT } from '../../src/coach-prompt';

/**
 * Lives in the Node-side project because it reads the specification off disk, which the
 * Workers runtime cannot do.
 *
 * The point is that §13.2 is used verbatim: an improvement to the coach's wording has to
 * be made in the specification, where the group can see it, and not quietly in code.
 */
describe('§13.2 — the system prompt is the specification\'s, verbatim', () => {
  it('matches the fenced block character for character', () => {
    const spec = readFileSync(resolve(import.meta.dirname, '../../../VERIFICATION_DRILL_SPEC.md'), 'utf8');
    const block = /### 13\.2 System prompt\s*\n\n```\n([\s\S]*?)\n```/.exec(spec);

    expect(block, 'the §13.2 block could not be found in the specification').not.toBeNull();
    expect(block![1]!.length).toBeGreaterThan(1500);
    expect(COACH_SYSTEM_PROMPT).toBe(block![1]);
  });
});
