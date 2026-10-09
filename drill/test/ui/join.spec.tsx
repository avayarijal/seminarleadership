import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Join } from '../../src/client/participant/screens/Join';
import { BRIEF, describeRoundLength } from '../../src/client/participant/screens/WelcomeBrief';
import { recordingApi, type Call } from './helpers';

/**
 * The welcome brief on /join.
 *
 * Two properties matter here and they pull against each other: it has to be on screen
 * before there is a session to describe, and the one number on it — the round length —
 * has to be the session's own rather than a constant that would be wrong at every
 * rehearsal.
 */
const mountJoin = (
  initialJoinCode = '',
  handler: (call: Call) => { status: number; body: unknown } = () => ({
    status: 200,
    body: { sessionId: 's1', phase: 'lobby', round: 1, round1Seconds: 480 },
  }),
) => {
  const { api, calls } = recordingApi(handler);
  render(<Join api={api} initialJoinCode={initialJoinCode} onJoined={() => {}} />);
  return { calls };
};

describe('the welcome brief (/join)', () => {
  it('renders before a session exists, with no code entered and nothing looked up', () => {
    const { calls } = mountJoin();

    expect(document.querySelector('[data-welcome-brief]')).toBeTruthy();
    expect(screen.getByText(BRIEF.group)).toBeTruthy();
    expect(screen.getByText(BRIEF.documents)).toBeTruthy();
    expect(screen.getByText(BRIEF.job)).toBeTruthy();
    expect(screen.getByText(BRIEF.evidence)).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('says the round is timed without inventing a length it does not know', () => {
    mountJoin();
    expect((document.querySelector('[data-brief-clock]') as HTMLElement).textContent).toBe(BRIEF.timedUnknown);
    expect(document.body.textContent).not.toMatch(/\b8 minutes\b/);
  });

  it('states the session’s own round length once the code resolves', async () => {
    mountJoin('QMRT4');

    await waitFor(() =>
      expect((document.querySelector('[data-brief-clock]') as HTMLElement).textContent).toBe(
        BRIEF.timedKnown('8 minutes'),
      ),
    );
  });

  it('states a rehearsal clock as a rehearsal clock, not as eight minutes', async () => {
    mountJoin('QMRT4', () => ({
      status: 200,
      body: { sessionId: 's1', phase: 'lobby', round: 1, round1Seconds: 90 },
    }));

    await waitFor(() =>
      expect(document.body.textContent).toContain(BRIEF.timedKnown('90 seconds')),
    );
  });

  it('falls back quietly when the code is not a session', async () => {
    mountJoin('ZZZZZ', () => ({ status: 404, body: { error: { code: 'not_found', message: 'No such session.' } } }));

    await waitFor(() =>
      expect((document.querySelector('[data-brief-clock]') as HTMLElement).textContent).toBe(BRIEF.timedUnknown),
    );
    // The brief is still there; a wrong code is not a reason to withhold the framing.
    expect(document.querySelector('[data-welcome-brief]')).toBeTruthy();
  });

  it('gives away nothing about the documents, the count, the trap or round 2', () => {
    mountJoin();
    const brief = (document.querySelector('[data-welcome-brief]') as HTMLElement).textContent ?? '';

    expect(brief).not.toMatch(/Korimako|Kererū|Kereru|Kōkako|Kokako|Rimu/i);
    expect(brief).not.toMatch(/round 2|second round|arithmetic|causation|unsourced/i);
    // Nothing that tells a group how many errors to look for, or that one claim is fine.
    expect(brief).not.toMatch(/\b(one|two|three|four|five|\d+)\s+(errors?|mistakes?|claims?)\b/i);
    expect(brief).not.toMatch(/not everything|some claims are (true|correct)|checks out/i);
  });

  it('leaves the join form exactly where it was', () => {
    mountJoin();
    expect(screen.getByLabelText('Join code')).toBeTruthy();
    expect(screen.getByLabelText('Group name')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Join as a group' })).toBeTruthy();
  });

  it('does not look up a half-typed code', async () => {
    const { calls } = mountJoin();
    fireEvent.change(screen.getByLabelText('Join code'), { target: { value: 'QMR' } });

    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(calls).toEqual([]);
  });
});

describe('how the brief says a round length', () => {
  it('says it the way a person would', () => {
    expect(describeRoundLength(480)).toBe('8 minutes');
    expect(describeRoundLength(360)).toBe('6 minutes');
    expect(describeRoundLength(120)).toBe('2 minutes');
    expect(describeRoundLength(90)).toBe('90 seconds');
    expect(describeRoundLength(60)).toBe('1 minute');
    expect(describeRoundLength(45)).toBe('45 seconds');
  });
});
