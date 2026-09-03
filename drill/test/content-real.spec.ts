import { describe, expect, it } from 'vitest';
import { getScenario, scenarioIds, scenarioName } from '../src/content';
import { validateScenario } from '../src/content/validate';
import { ERROR_TYPES } from '../src/content/types';

const IDS = ['korimako', 'kereru', 'kokako', 'rimu'];

describe('the four authored scenarios', () => {
  it('all load and register', () => {
    expect(scenarioIds().sort()).toEqual([...IDS].sort());
  });

  for (const id of IDS) {
    it(`${id} passes validation`, () => {
      const scenario = getScenario(id);
      expect(scenario, `${id} is registered`).toBeDefined();
      expect(validateScenario(scenario!)).toEqual([]);
    });
  }

  it('carries 5 ERROR and 3 TRUE claims each, with types from the §15 vocabulary', () => {
    for (const id of IDS) {
      const scenario = getScenario(id)!;
      const errors = scenario.claims.filter((claim) => claim.status === 'ERROR');
      const trues = scenario.claims.filter((claim) => claim.status === 'TRUE');

      expect(errors, id).toHaveLength(5);
      expect(trues, id).toHaveLength(3);
      for (const claim of errors) expect(ERROR_TYPES, `${id}/${claim.id}`).toContain(claim.errorType);
      for (const claim of trues) expect(claim.errorType, `${id}/${claim.id}`).toBeNull();
    }
  });

  it('has a corrected memo and a closing line for every scenario', () => {
    for (const id of IDS) {
      const scenario = getScenario(id)!;
      expect(scenario.correctedMemo, id).not.toBeNull();
      expect(scenario.correctedMemo!.length, id).toBeGreaterThan(4);
      expect(scenario.closingLine, id).toContain('Same fact sheet, honest handling');
    }
  });

  it('opens each corrected memo with its TO/FROM/RE header', () => {
    for (const id of IDS) {
      const first = getScenario(id)!.correctedMemo![0]!;
      expect(first.type, id).toBe('prose');
      if (first.type !== 'prose') throw new Error('expected prose');
      expect(first.text, id).toMatch(/^TO: /);
      expect(first.text, id).toContain('FROM:');
      expect(first.text, id).toContain('RE:');
    }
  });

  it("gives Rimu's corrected memo its run-in sub-headings as heading blocks", () => {
    const blocks = getScenario('rimu')!.correctedMemo!;
    const headings = blocks.filter((block) => block.type === 'heading').map((block) => (block as { text: string }).text);
    expect(headings).toEqual(['Summary', 'Credit blocking', 'New accounts', 'Receivables', 'Disputes', 'Recommendation']);
  });

  it('keeps the corrected figures exactly as verified', () => {
    const text = (id: string) =>
      getScenario(id)!
        .correctedMemo!.map((block) => (block.type === 'table' ? '' : (block as { text: string }).text))
        .join(' ');

    expect(text('korimako')).toContain('$2,460,000');
    expect(text('korimako')).toContain('51.2%');
    expect(text('kereru')).toContain('$2,100,000');
    expect(text('kokako')).toContain('$9,830,000');
    expect(text('rimu')).toContain('12.7%, about one in eight');
    expect(text('rimu')).toContain('a release rate of 91.5%');
    expect(text('rimu')).toContain('74% of new accounts');
  });

  it('resolves display names', () => {
    expect(scenarioName('korimako')).toBe('Korimako IT Ltd');
    expect(scenarioName('kereru')).toBe('Kererū Freight Ltd');
    expect(scenarioName('kokako')).toBe('Kōkako Credit Union');
    expect(scenarioName('rimu')).toBe('Rimu Components Ltd');
    expect(scenarioName('nope')).toBeNull();
    expect(scenarioName(null)).toBeNull();
  });
});

describe('transcription fidelity', () => {
  it("preserves Rimu's em dash at paragraph 2, sentence 1", () => {
    const sentence = getScenario('rimu')!.documentB[2]![1]!;
    expect(sentence).toBe('This is no longer an exception process — it is a standing workload.');
    expect(sentence).toContain('—');
  });

  it('preserves macrons', () => {
    expect(getScenario('kereru')!.name).toContain('ū'); // ū
    expect(getScenario('kokako')!.name).toContain('ō'); // ō
    expect(getScenario('kereru')!.documentB[1]![2]).toContain('Kererū');
    expect(getScenario('kokako')!.documentB[1]![2]).toContain('Kōkako');
  });

  it('keeps documentA table rows as label/value pairs', () => {
    const tables = getScenario('rimu')!.documentA.filter((block) => block.type === 'table');
    expect(tables).toHaveLength(4);

    const first = tables[0]!;
    if (first.type !== 'table') throw new Error('expected a table');
    expect(first.rows[0]).toEqual({ label: 'Sales orders created', value: '4,820' });
    expect(first.rows[2]).toEqual({
      label: '— of those, released manually by the credit team',
      value: '559',
    });
  });

  it('keeps the deliberate errors exactly as authored', () => {
    // If any of these ever "get fixed", the activity stops working.
    expect(getScenario('korimako')!.documentB[1]![1]).toContain('$2.7 million');
    expect(getScenario('kereru')!.documentB[0]![1]).toContain('$2.4 million');
    expect(getScenario('kokako')!.documentB[0]![1]).toContain('$11.2 million');
    expect(getScenario('rimu')!.documentB[2]![0]).toContain('Roughly one in six');
    expect(getScenario('rimu')!.documentB[2]![2]).toContain('a release rate of over 95%');
  });

  it('shares one instructions string across all four', () => {
    const first = getScenario('korimako')!.instructions;
    expect(first).toContain('not everything suspicious is wrong');
    for (const id of IDS) expect(getScenario(id)!.instructions, id).toBe(first);
  });

  it('lets several claims point at one sentence, as intended', () => {
    const korimako = getScenario('korimako')!;
    const revenue = korimako.claims.filter((c) => c.memoSpan.para === 1 && c.memoSpan.sentence === 1);
    expect(revenue.map((c) => c.id)).toEqual(['k1', 'k2']);

    const rimu = getScenario('rimu')!;
    const release = rimu.claims.filter((c) => c.memoSpan.para === 2 && c.memoSpan.sentence === 2);
    expect(release.map((c) => c.id)).toEqual(['r2', 'r3']);
  });
});
