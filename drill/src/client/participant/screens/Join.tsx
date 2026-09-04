import { useEffect, useState } from 'react';
import { ApiError, type Api } from '../lib/api';
import { Column, ErrorNote } from './Chrome';
import { WelcomeBrief } from './WelcomeBrief';

/** Join codes are five characters (§8), so there is a point at which one is whole. */
const JOIN_CODE_LENGTH = 5;

/** Long enough that typing five characters is one lookup, short enough to feel instant. */
const LOOKUP_DELAY_MS = 350;

export interface JoinResult {
  sessionId: string;
  trioId: string;
  trioToken: string;
  joinCode: string;
  resumeCode: string | null;
}

/**
 * /join — the only screen a trio reaches without a token.
 *
 * The prototype's business-case picker is gone: scenarios are dealt at start (§11) and
 * nobody chooses, so the grid, the disabled "Live build only" cards and the helper text
 * about picking a case all go with it. The name field, its copy and the layout are kept
 * as they were.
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

  useEffect(() => {
    if (code.length !== JOIN_CODE_LENGTH) {
      setRound1Seconds(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .sessionByCode(code)
        .then((session) => {
          if (!cancelled) setRound1Seconds(session.round1Seconds);
        })
        .catch(() => {
          if (!cancelled) setRound1Seconds(null);
        });
    }, LOOKUP_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, code]);

  const describe = (caught: unknown): string =>
    caught instanceof ApiError ? caught.message : 'Could not reach the server. Try again.';

  const join = async (): Promise<void> => {
    setError(null);
    if (!code) return setError('Enter the join code shown on the screen.');
    if (!name.trim()) return setError('Enter a trio name.');

    setBusy('join');
    try {
      const session = await api.sessionByCode(code);
      const trio = await api.enrol(session.sessionId, name.trim());
      onJoined({
        sessionId: session.sessionId,
        trioId: trio.trioId,
        trioToken: trio.trioToken,
        joinCode: code,
        resumeCode: trio.resumeCode,
      });
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(null);
    }
  };

  /**
   * Recovery, not enrolment (D6). It is deliberately quiet — a trio that has not lost a
   * device never needs it — and it never touches the join path's state, so a mistyped
   * code costs nothing.
   */
  const resume = async (): Promise<void> => {
    setResumeError(null);
    if (!code) return setResumeError('Enter the join code first, then your resume code.');
    if (resumeCode.trim().length === 0) return setResumeError('Enter the 4-character code from your trio.');

    setBusy('resume');
    try {
      const session = await api.sessionByCode(code);
      const trio = await api.resume(session.sessionId, resumeCode.trim().toUpperCase());
      onJoined({
        sessionId: session.sessionId,
        trioId: trio.trioId,
        trioToken: trio.trioToken,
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
      <p style={{ margin: 0, opacity: 0.72 }}>One device per trio. Pick a trio name your table agrees on.</p>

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
        <label htmlFor="vd-trio">Trio name</label>
        <input
          className="input"
          id="vd-trio"
          placeholder="e.g. Table 4"
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void join();
          }}
        />
      </div>

      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={busy !== null || !code || !name.trim()}
        onClick={() => void join()}
      >
        {busy === 'join' ? 'Joining…' : 'Join as a trio'}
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
            The code shown to your trio when it first joined. It brings this device back into the round
            your trio is already in.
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
