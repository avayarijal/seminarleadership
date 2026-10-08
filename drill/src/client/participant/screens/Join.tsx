import { useEffect, useState } from 'react';
import { ApiError, type Api, type ScenarioChoice } from '../lib/api';
import { Column, ErrorNote } from './Chrome';
import { WelcomeBrief } from './WelcomeBrief';

/** Join codes are five characters (§8), so there is a point at which one is whole. */
const JOIN_CODE_LENGTH = 5;

/** Long enough that typing five characters is one lookup, short enough to feel instant. */
const LOOKUP_DELAY_MS = 350;

/**
 * How often the lookup is repeated while the picker is on screen.
 *
 * The counts have to move as other groups choose, and /join holds no token, so it cannot
 * open a socket (§10.5's event list is closed anyway). Five seconds is slow enough to be
 * a rounding error against what the object already serves and fast enough that a group
 * deciding between two industries sees the room fill in.
 */
const COUNT_POLL_MS = 5000;

/**
 * One memo on offer.
 *
 * A real radio inside a label, so arrow keys, Tab and a screen reader all behave without
 * being re-implemented; the card is the visible control and the input is only hidden
 * visually, never from the accessibility tree.
 *
 * The count is phrased rather than shown as a bare number because a bare "2" next to an
 * industry reads as a rating. It is also the one part of this card that changes while
 * somebody is looking at it, so it says what it is counting every time.
 */
const ScenarioCard = ({
  scenario,
  selected,
  onSelect,
}: {
  scenario: ScenarioChoice;
  selected: boolean;
  onSelect: () => void;
}) => (
  <label
    className="card"
    data-selected={selected ? 'true' : 'false'}
    style={{
      cursor: 'pointer',
      gap: 'var(--space-1)',
      border: '1px solid transparent',
      outline: selected ? '2px solid var(--color-accent)' : 'none',
      outlineOffset: '-2px',
      background: selected ? 'var(--color-accent-100)' : 'var(--color-surface)',
    }}
  >
    <input
      type="radio"
      name="vd-memo"
      value={scenario.id}
      checked={selected}
      onChange={onSelect}
      style={{ position: 'absolute', opacity: 0, width: 1, height: 1, pointerEvents: 'none' }}
    />
    <span className="card-kicker">{scenario.industry}</span>
    <span className="card-title">{scenario.name}</span>
    <span className="card-body" style={{ opacity: 0.75 }}>
      {scenario.blurb}
    </span>
    <span className="card-meta">
      {scenario.chosenCount === 0
        ? 'No groups yet'
        : scenario.chosenCount === 1
          ? '1 group has taken this'
          : `${scenario.chosenCount} groups have taken this`}
    </span>
  </label>
);

export interface JoinResult {
  sessionId: string;
  trioId: string;
  trioToken: string;
  joinCode: string;
  resumeCode: string | null;
}

/**
 * /join — the only screen a group reaches without a token.
 *
 * The memo picker is back. It was removed when scenarios were dealt at start, and §11
 * now has each group choose its own round-1 industry, so the prototype's card grid
 * returns — this time listing the session's real pool rather than three placeholder
 * companies, and with a live count of how many groups have taken each one. Nobody is
 * blocked from a popular industry; the counts are there so a room can spread itself
 * without being told to.
 *
 * Above the form sits the welcome brief, which the prototype carried on the role picker
 * we cut. It renders before any session exists — a device that opened the URL early, or
 * mistyped the code, still learns what it is here to do.
 */
export const Join = ({
  api,
  initialJoinCode,
  onJoined,
}: {
  api: Api;
  initialJoinCode: string;
  onJoined: (result: JoinResult) => void;
}) => {
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [name, setName] = useState('');
  const [scenarios, setScenarios] = useState<ScenarioChoice[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [resumeCode, setResumeCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'join' | 'resume' | null>(null);

  const code = joinCode.trim().toUpperCase();

  /**
   * The round length, for the brief. Looked up once the code is a whole one, because
   * that is the first moment there is a session to ask about — the scanned ?c= path has
   * it on arrival, so the common case is one lookup on mount. A failure is silent: the
   * brief falls back to saying the round is timed without saying how long, and the join
   * button reports the real error when it is pressed.
   */
  const [round1Seconds, setRound1Seconds] = useState<number | null>(null);

  /**
   * The same lookup, repeated, because it now also carries the pick counts.
   *
   * A failed poll keeps whatever was last known rather than emptying the picker: a group
   * mid-decision must not watch the cards vanish because one request timed out. Only the
   * first lookup can leave the list empty, and that case is handled below — the picker
   * says so and the join goes ahead without a pick.
   */
  useEffect(() => {
    if (code.length !== JOIN_CODE_LENGTH) {
      setRound1Seconds(null);
      setScenarios([]);
      setPicked(null);
      return;
    }

    let cancelled = false;
    const read = (): void => {
      api
        .sessionByCode(code)
        .then((session) => {
          if (cancelled) return;
          setRound1Seconds(session.round1Seconds);
          setScenarios(session.scenarios ?? []);
        })
        .catch(() => {
          if (!cancelled) setRound1Seconds(null);
        });
    };

    const first = setTimeout(read, LOOKUP_DELAY_MS);
    const repeat = setInterval(read, COUNT_POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(repeat);
    };
  }, [api, code]);

  /**
   * A pick that is no longer on offer is dropped rather than submitted — the presenter
   * can change the pool while the lobby is open, and a stale id would be a 422 at the
   * worst possible moment.
   */
  useEffect(() => {
    if (picked !== null && scenarios.length > 0 && !scenarios.some((each) => each.id === picked)) {
      setPicked(null);
    }
  }, [picked, scenarios]);

  const describe = (caught: unknown): string =>
    caught instanceof ApiError ? caught.message : 'Could not reach the server. Try again.';

  const join = async (): Promise<void> => {
    setError(null);
    if (!code) return setError('Enter the join code shown on the screen.');
    if (!name.trim()) return setError('Enter a group name.');
    if (scenarios.length > 0 && picked === null) return setError('Pick the memo your group will check.');

    setBusy('join');
    try {
      const session = await api.sessionByCode(code);
      const group = await api.enrol(session.sessionId, name.trim(), picked);
      onJoined({
        sessionId: session.sessionId,
        trioId: group.trioId,
        trioToken: group.trioToken,
        joinCode: code,
        resumeCode: group.resumeCode,
      });
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(null);
    }
  };

  /**
   * Recovery, not enrolment (D6). It is deliberately quiet — a group that has not lost a
   * device never needs it — and it never touches the join path's state, so a mistyped
   * code costs nothing.
   */
  const resume = async (): Promise<void> => {
    setResumeError(null);
    if (!code) return setResumeError('Enter the join code first, then your resume code.');
    if (resumeCode.trim().length === 0) return setResumeError('Enter the 4-character code from your group.');

    setBusy('resume');
    try {
      const session = await api.sessionByCode(code);
      const group = await api.resume(session.sessionId, resumeCode.trim().toUpperCase());
      onJoined({
        sessionId: session.sessionId,
        trioId: group.trioId,
        trioToken: group.trioToken,
        joinCode: code,
        resumeCode: resumeCode.trim().toUpperCase(),
      });
    } catch (caught) {
      setResumeError(describe(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Column>
      <WelcomeBrief round1Seconds={round1Seconds} />

      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '30px', margin: 0 }}>Join the round</h2>
      <p style={{ margin: 0, opacity: 0.72 }}>One device per group. Pick a group name your table agrees on.</p>

      <div className="field">
        <label htmlFor="vd-code">Join code</label>
        <input
          className="input"
          id="vd-code"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="5 characters"
          value={joinCode}
          onChange={(event) => setJoinCode(event.target.value)}
        />
        <p style={{ margin: '4px 0 0', fontSize: '12.5px', opacity: 0.6 }}>
          Shown on the presenter's screen at the front of the room. Scanning the QR code fills this in
          for you.
        </p>
      </div>

      <div className="field">
        <label htmlFor="vd-group">Group name</label>
        <input
          className="input"
          id="vd-group"
          placeholder="e.g. Table 4"
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void join();
          }}
        />
      </div>

      {scenarios.length > 0 && (
        <div className="field">
          <span id="vd-memo-label" style={{ fontWeight: 600, fontSize: '13px' }}>
            Which memo will you check?
          </span>
          <p style={{ margin: '2px 0 8px', fontSize: '12.5px', opacity: 0.6 }}>
            Every memo is the same length and holds the same kinds of mistake. Pick the industry your
            group would rather read — more than one group can take the same one.
          </p>
          <div role="radiogroup" aria-labelledby="vd-memo-label" style={{ display: 'grid', gap: 'var(--space-2)' }}>
            {scenarios.map((scenario) => (
              <ScenarioCard
                key={scenario.id}
                scenario={scenario}
                selected={picked === scenario.id}
                onSelect={() => setPicked(scenario.id)}
              />
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={busy !== null || !code || !name.trim() || (scenarios.length > 0 && picked === null)}
        onClick={() => void join()}
      >
        {busy === 'join' ? 'Joining…' : 'Join as a group'}
      </button>

      {error && <ErrorNote>{error}</ErrorNote>}

      <hr className="hr" />

      {!resumeOpen ? (
        <button
          type="button"
          className="btn btn-ghost"
          style={{ alignSelf: 'flex-start', padding: '4px 10px', fontSize: '13px' }}
          onClick={() => setResumeOpen(true)}
        >
          Already joined? Enter your code
        </button>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          <div className="field">
            <label htmlFor="vd-resume">Resume code</label>
            <input
              className="input"
              id="vd-resume"
              maxLength={4}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="4 characters"
              value={resumeCode}
              onChange={(event) => setResumeCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void resume();
              }}
            />
          </div>
          <p style={{ margin: 0, fontSize: '12.5px', opacity: 0.6 }}>
            The code shown to your group when it first joined. It brings this device back into the round
            your group is already in.
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setResumeOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy !== null}
              onClick={() => void resume()}
            >
              {busy === 'resume' ? 'Resuming…' : 'Resume'}
            </button>
          </div>
          {resumeError && <ErrorNote>{resumeError}</ErrorNote>}
        </div>
      )}
    </Column>
  );
};
