import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { Join } from '../../src/client/participant/screens/Join';
import { recordingApi, type Call } from './helpers';

/**
 * §11 — the memo picker on /join.
 *
 * Two things have to hold at once. A group must be able to choose, and a group whose
 * lookup never arrived must still be able to join: the picker is the feature, but a
 * device that cannot see it is not a device that sits out the round.
 */

const SCENARIOS = [
  {
    id: 'korimako',
    name: 'Korimako IT Ltd',
    industry: 'IT services',
    blurb: 'A Hamilton managed IT services firm deciding whether to launch a cybersecurity line.',
    chosenCount: 0,
  },
  {
    id: 'kereru',
    name: 'Kererū Freight Ltd',
    industry: 'Logistics',
    blurb: 'A Tauranga freight forwarder deciding whether to roll out an AI carrier-coordination pilot.',
    chosenCount: 1,
  },
  {
    id: 'kokako',
    name: 'Kōkako Credit Union',
    industry: 'Banking',
    blurb: 'A Palmerston North credit union deciding whether to extend an AI onboarding pilot.',
    chosenCount: 2,
  },
];

const lookup = (scenarios: unknown = SCENARIOS) => ({
  status: 200,
  body: { sessionId: 's1', phase: 'lobby', round: 1, round1Seconds: 480, scenarios },
});

const mount = (
  handler: (call: Call) => { status: number; body: unknown } = () => lookup(),
  onJoined: (result: unknown) => void = () => {},
) => {
  const { api, calls } = recordingApi(handler);
  render(<Join api={api} initialJoinCode="QMRT4" onJoined={onJoined as never} />);
  return { calls };
};

const pick = async (industry: string) => {
  const card = await screen.findByText(industry);
  fireEvent.click(card.closest('label') as HTMLElement);
};

describe('the memo picker', () => {
  it('lists the session pool by industry, with the company and the blurb', async () => {
    mount();

    expect(await screen.findByText('IT services')).toBeTruthy();
    expect(screen.getByText('Logistics')).toBeTruthy();
    expect(screen.getByText('Banking')).toBeTruthy();
    expect(screen.getByText('Korimako IT Ltd')).toBeTruthy();
    expect(screen.getByText(/credit union deciding whether to extend/)).toBeTruthy();
  });

  it('says how many groups have taken each one, phrased rather than as a bare number', async () => {
    mount();

    expect(await screen.findByText('No groups yet')).toBeTruthy();
    expect(screen.getByText('1 group has taken this')).toBeTruthy();
    expect(screen.getByText('2 groups have taken this')).toBeTruthy();
  });

  it('sends the pick with the enrolment', async () => {
    const { calls } = mount((call) =>
      call.method === 'POST'
        ? { status: 201, body: { trioId: 't1', trioToken: 'tok', resumeCode: 'QK4M' } }
        : lookup(),
    );

    await pick('Banking');
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Table 4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join as a group' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    const enrol = calls.find((call) => call.method === 'POST')!;
    expect(enrol.body).toEqual({ name: 'Table 4', scenarioId: 'kokako' });
  });

  it('will not join until a memo is picked', async () => {
    mount();
    await screen.findByText('Banking');
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Table 4' } });

    const button = screen.getByRole('button', { name: 'Join as a group' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    await pick('Logistics');
    expect((screen.getByRole('button', { name: 'Join as a group' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not cap a popular industry — any count is still selectable', async () => {
    mount((call) =>
      call.method === 'POST'
        ? { status: 201, body: { trioId: 't1', trioToken: 'tok', resumeCode: 'QK4M' } }
        : lookup([{ ...SCENARIOS[2], chosenCount: 8 }]),
    );

    expect(await screen.findByText('8 groups have taken this')).toBeTruthy();
    await pick('Banking');
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Table 4' } });
    expect((screen.getByRole('button', { name: 'Join as a group' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('the counts move while a group is deciding', () => {
  it('re-reads the lookup and updates a count without being touched', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let count = 0;
      mount(() => lookup([{ ...SCENARIOS[0], chosenCount: count }]));

      await vi.advanceTimersByTimeAsync(400);
      await waitFor(() => expect(screen.getByText('No groups yet')).toBeTruthy());

      count = 3;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5100);
      });
      await waitFor(() => expect(screen.getByText('3 groups have taken this')).toBeTruthy());
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the last known counts when a poll fails, rather than emptying the picker', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let fail = false;
      mount(() =>
        fail
          ? { status: 500, body: { error: { code: 'not_found', message: 'gone' } } }
          : lookup([{ ...SCENARIOS[1], chosenCount: 2 }]),
      );

      await vi.advanceTimersByTimeAsync(400);
      await waitFor(() => expect(screen.getByText('2 groups have taken this')).toBeTruthy());

      fail = true;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5100);
      });

      // Still on screen. A group mid-decision does not watch the cards disappear.
      expect(screen.getByText('Logistics')).toBeTruthy();
      expect(screen.getByText('2 groups have taken this')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a device that never saw the choices can still join', () => {
  /**
   * The degraded path. When the lookup fails outright there is nothing to pick from, so
   * the picker is absent, the button does not demand a choice, and enrolment goes out
   * with a null scenarioId — the server deals the thinnest memo instead.
   */
  it('joins with no pick when the lookup never returned any scenarios', async () => {
    const { calls } = mount((call) =>
      call.method === 'POST'
        ? { status: 201, body: { trioId: 't1', trioToken: 'tok', resumeCode: 'QK4M' } }
        : { status: 200, body: { sessionId: 's1', phase: 'lobby', round: 1, round1Seconds: 480 } },
    );

    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(screen.queryByText('Which memo will you check?')).toBeNull();

    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Table 4' } });
    const button = screen.getByRole('button', { name: 'Join as a group' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);

    await waitFor(() => expect(calls.some((call) => call.method === 'POST')).toBe(true));
    expect(calls.find((call) => call.method === 'POST')!.body).toEqual({ name: 'Table 4', scenarioId: null });
  });
});

describe('the picker carries no answer data (G1)', () => {
  it('shows nothing about claims, error counts or ground truths', async () => {
    mount();
    await screen.findByText('Banking');

    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/\b(one|two|three|four|five|eight|\d+)\s+(errors?|mistakes?|claims?)\b/i);
    expect(text).not.toMatch(/arithmetic|causation|unsourced|ground truth|answer key/i);
  });
});
