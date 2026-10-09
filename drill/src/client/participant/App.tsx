import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Api, type TrioState } from './lib/api';
import { SessionStore, type StoredSession } from './lib/store';
import { isBuilt, resolveParticipantRoute, revealIsAllowed, type ParticipantRoute } from './lib/guard';
import { connectRealtime, type Realtime, type RealtimeStatus } from '../shared/realtime';
import { joinCodeFromUrl } from './lib/entry';
import { Header } from './screens/Chrome';
import { Join, type JoinResult } from './screens/Join';
import { Waiting } from './screens/Waiting';
import { Locked } from './screens/Locked';
import { Placeholder } from './screens/Placeholder';
import { StatusRow } from './screens/drill/StatusRow';
import { Drill } from './screens/drill/Drill';
import { Report } from './screens/Report';
import { Reveal } from './screens/Reveal';

/**
 * The participant app.
 *
 * The server decides which screen this device is on (§12). The URL is written to match
 * so a refresh lands somewhere sensible and the address bar is not a lie, but it is
 * never read as authority: on load the guard runs against server state and replaces
 * whatever the URL said.
 */
export const App = ({ api, store }: { api?: Api; store?: SessionStore } = {}) => {
  const client = useMemo(() => api ?? new Api(), [api]);
  const sessions = useMemo(() => store ?? new SessionStore(), [store]);

  const [session, setSession] = useState<StoredSession | null>(() => sessions.read());
  const [state, setState] = useState<TrioState | null>(null);
  const [resumeCodeHint, setResumeCodeHint] = useState<string | null>(null);
  const [revealOpen, setRevealOpen] = useState(false);
  const [connection, setConnection] = useState<RealtimeStatus>('connecting');
  const pollerRef = useRef<Realtime | null>(null);

  // The token is attached to every authenticated call for as long as this session lasts.
  useEffect(() => {
    client.setToken(session?.trioToken ?? null);
  }, [client, session]);

  useEffect(() => {
    pollerRef.current?.stop();
    pollerRef.current = null;
    if (!session) {
      setState(null);
      return;
    }

    const realtime = connectRealtime({
      socketUrl: () => `/socket?token=${encodeURIComponent(session.trioToken)}`,
      fetchState: () => client.trioState(session.trioId),
      onState: setState,
      onStatus: setConnection,
    });
    pollerRef.current = realtime;
    return () => realtime.stop();
  }, [client, session]);

  const route: ParticipantRoute = resolveParticipantRoute({
    trio: session ? { trioId: session.trioId } : null,
    state,
  });

  // /reveal is the one move the group makes for itself, and it only stands while the
  // guard still says /report — a new round pulls the device back to /drill underneath it.
  const allowReveal = revealIsAllowed({ trio: session ? { trioId: session.trioId } : null, state });
  const effective: ParticipantRoute = revealOpen && allowReveal ? '/reveal' : route;
  useEffect(() => {
    if (!allowReveal && revealOpen) setRevealOpen(false);
  }, [allowReveal, revealOpen]);

  // Keep the address bar honest without letting it steer.
  useEffect(() => {
    if (globalThis.location?.pathname !== effective) {
      globalThis.history?.replaceState(null, '', effective + globalThis.location.search);
    }
  }, [effective]);

  const onJoined = useCallback(
    (result: JoinResult) => {
      const stored: StoredSession = {
        sessionId: result.sessionId,
        trioId: result.trioId,
        trioToken: result.trioToken,
        joinCode: result.joinCode,
      };
      sessions.write(stored);
      setResumeCodeHint(result.resumeCode);
      setSession(stored);
    },
    [sessions],
  );

  const trioName = state?.name ?? null;
  const resumeCode = state?.resumeCode ?? resumeCodeHint;

  /** Pulls fresh state now rather than waiting for the next poll tick. */
  const refresh = useCallback(() => {
    void pollerRef.current?.refresh();
  }, []);

  return (
    /**
     * The shell. `app-shell-drill` is set by the route, not by a width — the wide
     * layout's columns scroll inside the viewport rather than with the page, and that
     * must not apply to /report or /reveal, which are long documents meant to scroll.
     * The width half of the decision is made entirely in theme.css (D28).
     */
    <div className={`app-shell${effective === '/drill' ? ' app-shell-drill' : ''}`}>
      <Header trioName={trioName} resumeCode={resumeCode} connection={connection}>
        {effective === '/drill' && state && (
          <StatusRow
            startedAt={state.startedAt}
            endsAt={state.endsAt}
            coachRemaining={state.coachRemaining}
          />
        )}
      </Header>
      {effective === '/join' && (
        <Join
          api={client}
          initialJoinCode={joinCodeFromUrl(globalThis.location?.search ?? '')}
          onJoined={onJoined}
        />
      )}
      {effective === '/waiting' && <Waiting trioName={trioName ?? ''} />}
      {effective === '/drill' && state && <Drill api={client} state={state} onChanged={refresh} />}
      {effective === '/report' && state && (
        <Report api={client} state={state} onOpenReveal={() => setRevealOpen(true)} />
      )}
      {effective === '/reveal' && state && (
        <Reveal api={client} state={state} onBack={() => setRevealOpen(false)} />
      )}
      {effective === '/locked' && state && (
        <Locked
          trioName={trioName ?? ''}
          flagCount={state.flagCount}
          submittedCount={state.submittedCount}
          expectedTrioCount={state.expectedTrioCount}
        />
      )}
      {!isBuilt(effective) && <Placeholder route={effective} />}
    </div>
  );
};
