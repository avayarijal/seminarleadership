import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getScenario } from '../../src/content';

/**
 * The content modules must still say exactly what the authoring source says.
 *
 * SCENARIO_CONTENT_SOURCE.md is the one place the memo text and the claim keys were
 * written together, which is what guarantees a quote is really in the sentence it points
 * at. If the two drift, the marking agent grades against text that is not in the
 * document — the failure this whole check exists to prevent.
 *
 * Lives in the Node-side project because it reads the file off disk.
 */
const SOURCE = resolve(import.meta.dirname, '../../../SCENARIO_CONTENT_SOURCE.md');
const IDS = ['korimako', 'kereru', 'kokako', 'rimu'];

interface SourceScenario {
  sentences: string[];
  claims: Array<{ id: string; quotedText: string; groundTruth: string }>;
}

const parseSource = (): Record<string, SourceScenario> => {
  const text = readFileSync(SOURCE, 'utf8');
  const parts = text.split(/^# \d+\. .*?— `(\w+)`\s*$/m);
  const out: Record<string, SourceScenario> = {};

  for (let i = 1; i < parts.length; i += 2) {
    const id = parts[i]!;
    const body = parts[i + 1]!;

    const documentB = body.split('## documentB')[1]!.split('## claims')[0]!;
    const sentences = [...documentB.matchAll(/^\d+\.\s+`(.*)`\s*$/gm)].map((match) => match[1]!);

    const claimsBlock = body.split('## claims')[1]!;
    const claims = [...claimsBlock.matchAll(/^\|\s*`([a-z]\d)`\s*\|(.*)$/gm)].map((match) => {
      const cells = match[2]!.split('|').map((cell) => cell.trim());
      return {
        id: match[1]!,
        quotedText: cells[0]!.replace(/^`|`$/g, ''),
        groundTruth: cells[4]!,
      };
    });

    out[id] = { sentences, claims };
  }
  return out;
};

describe('the modules match the authoring source, byte for byte', () => {
  const source = parseSource();

  it('parsed all four scenarios out of the source file', () => {
    expect(Object.keys(source).sort()).toEqual([...IDS].sort());
    for (const id of IDS) {
      expect(source[id]!.claims, id).toHaveLength(8);
      expect(source[id]!.sentences.length, id).toBeGreaterThan(5);
    }
  });

  for (const id of IDS) {
    it(`${id}: every memo sentence is transcribed exactly`, () => {
      const module = getScenario(id)!.documentB.flat();
      for (const sentence of source[id]!.sentences) {
        expect(module, `${id}: "${sentence.slice(0, 50)}…"`).toContain(sentence);
      }
      expect(module).toHaveLength(source[id]!.sentences.length);
    });

    it(`${id}: every claim quote and ground truth is transcribed exactly`, () => {
      const module = getScenario(id)!.claims;
      for (const claim of source[id]!.claims) {
        const found = module.find((each) => each.id === claim.id);
        expect(found, `${id}/${claim.id} missing`).toBeDefined();
        expect(found!.quotedText, `${id}/${claim.id} quote`).toBe(claim.quotedText);
        expect(found!.groundTruth, `${id}/${claim.id} ground truth`).toBe(claim.groundTruth);
      }
    });
  }

  it('names both halves where a true claim shares a sentence with an error', () => {
    // The reveal marks such a sentence terracotta as a whole, so the ground truth is
    // where the trio learns that the figure beside the wrong one was right.
    for (const [id, claimId] of [
      ['korimako', 'k2'],
      ['kereru', 'e2'],
      ['kokako', 'o2'],
    ] as const) {
      const claim = getScenario(id)!.claims.find((each) => each.id === claimId)!;
      expect(claim.groundTruth, `${id}/${claimId}`).toContain('in the same sentence is correct');
      expect(claim.groundTruth, `${id}/${claimId}`).toContain('add the three lines up');
    }

    const rimu = getScenario('rimu')!.claims.find((each) => each.id === 'r2')!;
    expect(rimu.groundTruth).toContain('are both correct');
    expect(rimu.groundTruth).toContain('add to the 611 blocked');
  });
});
