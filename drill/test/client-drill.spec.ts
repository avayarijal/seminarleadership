import { describe, expect, it } from 'vitest';
import {
  FALLBACK_URGENT_MS,
  claimIsUsable,
  flagCountLabel,
  flagAtSpan,
  flagsForSpan,
  flagsMissingEvidence,
  formatRemaining,
  isSpanFlagged,
  isUrgent,
  remainingMs,
} from '../src/client/participant/lib/drill';
import type { Flag } from '../src/client/participant/lib/api';

const flag = (over: Partial<Flag> = {}): Flag => ({
  id: 'f1',
  trioRoundId: 'tr1',
  claim: 'Headcount has grown 35% since 2024',
  evidence: 'The fact sheet says 20 → 27.',
  source: 'tap',
  memoSpan: { para: 1, sentence: 1 },
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe('the clock is a view of endsAt (G5, D11)', () => {
  const endsAt = 1_480_000;

  it('formats what is left, never counting locally', () => {
    expect(formatRemaining(endsAt, 1_000_000)).toBe('8:00');
    expect(formatRemaining(endsAt, 1_180_000)).toBe('5:00');
    expect(formatRemaining(endsAt, endsAt - 1_000)).toBe('0:01');
  });

  it('floors at zero rather than going negative when the alarm is late', () => {
    expect(remainingMs(endsAt, endsAt + 60_000)).toBe(0);
    expect(formatRemaining(endsAt, endsAt + 60_000)).toBe('0:00');
  });

  it('shows nothing to count when there is no end time', () => {
    expect(formatRemaining(null, 1_000_000)).toBe('0:00');
    expect(isUrgent(null, null, 1_000_000)).toBe(false);
  });

  it('is urgent inside the last fifth of the round', () => {
    const startedAt = 1_000_000;
    expect(isUrgent(startedAt, endsAt, startedAt + 300_000)).toBe(false);
    expect(isUrgent(startedAt, endsAt, endsAt - 96_000)).toBe(true);
    expect(isUrgent(startedAt, endsAt, endsAt - 95_000)).toBe(true);
  });

  it('is not urgent once the round is over', () => {
    expect(isUrgent(1_000_000, endsAt, endsAt)).toBe(false);
  });

  it('falls back to a fixed threshold if the round length is unknown', () => {
    expect(isUrgent(null, endsAt, endsAt - FALLBACK_URGENT_MS - 1)).toBe(false);
    expect(isUrgent(null, endsAt, endsAt - FALLBACK_URGENT_MS + 1)).toBe(true);
  });
});

describe('which sentences carry a flag (departure 2)', () => {
  const flags = [flag(), flag({ id: 'f2', memoSpan: { para: 2, sentence: 0 } })];

  it('marks a sentence from the flag span, not its text', () => {
    expect(isSpanFlagged(flags, { para: 1, sentence: 1 })).toBe(true);
    expect(isSpanFlagged(flags, { para: 2, sentence: 0 })).toBe(true);
    expect(isSpanFlagged(flags, { para: 0, sentence: 0 })).toBe(false);
  });

  it('keeps the mark after the claim is reworded', () => {
    const reworded = [flag({ claim: 'the 35% headcount figure looks made up' })];
    expect(isSpanFlagged(reworded, { para: 1, sentence: 1 })).toBe(true);
  });

  it('marks nothing for a flag typed by hand', () => {
    const typed = [flag({ id: 'typed', source: 'typed', memoSpan: null })];
    expect(isSpanFlagged(typed, { para: 1, sentence: 1 })).toBe(false);
    expect(flagAtSpan(typed, { para: 1, sentence: 1 })).toBeNull();
  });

  it('offers the existing flag for a tapped sentence, so a second is never created', () => {
    expect(flagAtSpan(flags, { para: 1, sentence: 1 })?.id).toBe('f1');
    expect(flagAtSpan(flags, { para: 0, sentence: 0 })).toBeNull();
  });

  it('reports every flag against one span, if two ever exist', () => {
    const doubled = [flag({ id: 'a' }), flag({ id: 'b' })];
    expect(flagsForSpan(doubled, { para: 1, sentence: 1 }).map((each) => each.id)).toEqual(['a', 'b']);
  });
});

describe('the evidence rule at the form (§10.4)', () => {
  it('names the flags that would fail a deliberate submit', () => {
    const flags = [
      flag({ id: 'ok' }),
      flag({ id: 'blank', evidence: '' }),
      flag({ id: 'spaces', evidence: '   ' }),
      flag({ id: 'newline', evidence: '\n\t' }),
    ];
    expect(flagsMissingEvidence(flags).map((each) => each.id)).toEqual(['blank', 'spaces', 'newline']);
  });

  it('lets a flag exist with a claim and no evidence (D10)', () => {
    expect(claimIsUsable('Headcount has grown 35%')).toBe(true);
    expect(claimIsUsable('   ')).toBe(false);
    expect(claimIsUsable('')).toBe(false);
  });
});

describe('counting flags', () => {
  it('reads naturally at one and at many', () => {
    expect(flagCountLabel(0)).toBe('0 flags');
    expect(flagCountLabel(1)).toBe('1 flag');
    expect(flagCountLabel(5)).toBe('5 flags');
  });
});
