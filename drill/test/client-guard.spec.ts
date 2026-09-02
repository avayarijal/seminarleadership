import { describe, expect, it } from 'vitest';
import {
  isBuilt,
  PARTICIPANT_ROUTES,
  PHASE_THAT_BUILDS,
  resolveParticipantRoute,
  revealIsAllowed,
} from '../src/client/participant/lib/guard';
import type { TrioState } from '../src/client/participant/lib/api';

const trio = { trioId: 't1' };

const state = (over: Partial<TrioState> = {}): TrioState => ({
  trioId: 't1',
  name: 'Table 4',
  resumeCode: 'QK4M',
  phase: 'lobby',
  round: 1,
  startedAt: null,
  endsAt: null,
  scenarioId: null,
  scenarioName: null,
  coachRemaining: null,
  submittedAt: null,
  flagCount: 0,
  submittedCount: 0,
  expectedTrioCount: 3,
  reportsReleasedAt: null,
  ...over,
});

describe('the phase guard (§12)', () => {
  it('sends a device with no trio to /join', () => {
    expect(resolveParticipantRoute({ trio: null, state: null })).toBe('/join');
    expect(resolveParticipantRoute({ trio: null, state: state({ phase: 'live' }) })).toBe('/join');
  });

  it('holds on /waiting until the first state lands', () => {
    expect(resolveParticipantRoute({ trio, state: null })).toBe('/waiting');
  });

  it('resolves lobby to /waiting', () => {
    expect(resolveParticipantRoute({ trio, state: state({ phase: 'lobby' }) })).toBe('/waiting');
  });

  it('resolves live-and-unsubmitted to /drill', () => {
    expect(resolveParticipantRoute({ trio, state: state({ phase: 'live' }) })).toBe('/drill');
  });

  it('resolves live-but-submitted to /locked', () => {
    expect(
      resolveParticipantRoute({ trio, state: state({ phase: 'live', submittedAt: 1_000 }) }),
    ).toBe('/locked');
  });

  it('resolves auditing to /locked', () => {
    expect(
      resolveParticipantRoute({ trio, state: state({ phase: 'auditing', submittedAt: 1_000 }) }),
    ).toBe('/locked');
  });

  it('resolves released to /report once reports are out', () => {
    expect(
      resolveParticipantRoute({
        trio,
        state: state({ phase: 'released', submittedAt: 1_000, reportsReleasedAt: 2_000 }),
      }),
    ).toBe('/report');
  });

  it('holds a trio on /locked if the phase moved but reports are not released', () => {
    expect(
      resolveParticipantRoute({
        trio,
        state: state({ phase: 'released', submittedAt: 1_000, reportsReleasedAt: null }),
      }),
    ).toBe('/locked');
  });

  it('pulls a device back to /drill when round 2 starts', () => {
    const reading = state({ phase: 'released', submittedAt: 1, reportsReleasedAt: 2 });
    expect(resolveParticipantRoute({ trio, state: reading })).toBe('/report');

    // next-round: round 2 live, reportsReleasedAt cleared, nothing submitted yet.
    const roundTwo = state({ phase: 'live', round: 2, submittedAt: null, reportsReleasedAt: null });
    expect(resolveParticipantRoute({ trio, state: roundTwo })).toBe('/drill');
  });

  it('never returns /reveal on its own', () => {
    for (const phase of ['lobby', 'live', 'auditing', 'released'] as const) {
      for (const submittedAt of [null, 1_000]) {
        for (const reportsReleasedAt of [null, 2_000]) {
          expect(
            resolveParticipantRoute({ trio, state: state({ phase, submittedAt, reportsReleasedAt }) }),
          ).not.toBe('/reveal');
        }
      }
    }
  });

  it('allows the reveal only while the guard says /report', () => {
    const released = state({ phase: 'released', submittedAt: 1, reportsReleasedAt: 2 });
    expect(revealIsAllowed({ trio, state: released })).toBe(true);
    expect(revealIsAllowed({ trio, state: state({ phase: 'live' }) })).toBe(false);
    expect(revealIsAllowed({ trio: null, state: released })).toBe(false);
  });

  it('always resolves to a real route, for every combination', () => {
    for (const phase of ['lobby', 'live', 'auditing', 'released'] as const) {
      for (const submittedAt of [null, 1_000]) {
        for (const reportsReleasedAt of [null, 2_000]) {
          const resolved = resolveParticipantRoute({
            trio,
            state: state({ phase, submittedAt, reportsReleasedAt }),
          });
          expect(PARTICIPANT_ROUTES, `${phase}/${submittedAt}/${reportsReleasedAt}`).toContain(resolved);
        }
      }
    }
  });
});

describe('deep links to screens this phase has not built', () => {
  it('knows which are built and which phase builds the rest', () => {
    expect(isBuilt('/join')).toBe(true);
    expect(isBuilt('/waiting')).toBe(true);
    expect(isBuilt('/locked')).toBe(true);
    expect(isBuilt('/drill')).toBe(true);
    expect(isBuilt('/report')).toBe(false);
    expect(isBuilt('/reveal')).toBe(false);

    expect(PHASE_THAT_BUILDS['/drill']).toBe('Phase 6b');
    expect(PHASE_THAT_BUILDS['/report']).toBe('Phase 6c');
  });

  it('resolves a deep link back to where the session actually is', () => {
    // Someone opens /report during the lobby. The URL is not authority.
    expect(resolveParticipantRoute({ trio, state: state({ phase: 'lobby' }) })).toBe('/waiting');
    // Or /join with a live session and a trio already on this device.
    expect(resolveParticipantRoute({ trio, state: state({ phase: 'live' }) })).toBe('/drill');
  });
});
