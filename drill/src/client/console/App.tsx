import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, ConsoleApi, type CreateSessionInput, type PresenterState } from './lib/api';
import { consoleEntryFromUrl, consoleUrl, type ConsoleCredentials } from './lib/entry';
import { connectRealtime, type Realtime, type RealtimeStatus } from '../shared/realtime';
import { Header, Refusal } from './screens/Chrome';
import { Setup } from './screens/Setup';
import { Handover } from './screens/Handover';
import { Lobby } from './screens/Lobby';
import { Live } from './screens/Live';
import { Chart, SPREAD_MAX } from './screens/Chart';
import { AUTH, CHART } from './copy';

/**
 * The presenter console.
 *
 * Like the participant app, the server decides what is on screen: the phase drives the
 * view. The console holds exactly four authoritative actions (§9) — start round 1,
 * release, start round 2, release — and each appears only in the phase that allows it.
 *
 * It never calls a group endpoint. G7 would refuse a presenter token on one anyway; the
 * point of not writing the call is that a projected bundle should not contain the code
 * that asks.
 *
 * A bare /console — no s, no k — is not a broken link but a session that does not exist
 * yet, and it gets the setup screen. Creating one does NOT drop into the lobby: §10.1
 * returns the presenter key once, so the link is handed over first and the lobby waits
 * on a press.
 */
type ConsoleView = 'lobby' | 'live' | 'chart';

export const App = ({ api, search }: { api?: ConsoleApi; search?: string } = {}) => {
  const client = useMemo(() => api ?? new ConsoleApi(), [api]);
  const entry = useMemo(
    () => consoleEntryFromUrl(search ?? globalThis.location?.search ?? ''),
    [search],
  );

  const [created, setCredentials] = useState<ConsoleCredentials | null>(
    () => (entry.kind === 'session' ? entry.credentials : null),
  );
  /**
   * The session created in this tab, until its link has been acknowledged. Held
   * separately from `created` so that clearing it reveals the lobby without touching
   * the credentials the rest of the console is already authenticating with.
   */
  const [handover, setHandover] = useState<{ url: string; joinCode: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [authorised, setAuthorised] = useState<boolean | null>(null);
  const [presenterToken, setPresenterToken] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [state, setState] = useState<PresenterState | null>(null);
  const [durations, setDurations] = useState<{ round1Seconds: number | null; round2Seconds: number | null }>({
    round1Seconds: null,
    round2Seconds: null,
  });
  const [view, setView] = useState<ConsoleView>('lobby');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<RealtimeStatus>('connecting');
  /** Bumped on every realtime event, so an open chart re-reads the counts. */
  const [revision, setRevision] = useState(0);
  const pollerRef = useRef<Realtime | null>(null);

  // The URL carries the key; the server turns it into a token (§10.1). A session made
  // on the setup screen takes the same path — one way in, rather than a second one that
  // only runs on the day it is least tested.
  useEffect(() => {
    if (!created) {
      if (entry.kind === 'incomplete') {
        setAuthorised(false);
        setRefusal(AUTH.urlIncomplete);
      }
      return;
    }

    let cancelled = false;
    client
      .presenterToken(created.sessionId, created.presenterKey)
      .then(({ presenterToken }) => {
        if (cancelled) return;
        client.setToken(presenterToken);
        setPresenterToken(presenterToken);
        setAuthorised(true);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setAuthorised(false);
        setRefusal(
          caught instanceof ApiError
            ? caught.status === 403
              ? AUTH.wrongKey
              : caught.message
            : AUTH.unreachable,
        );
      });
    return () => {
      cancelled = true;
    };
  }, [client, created, entry.kind]);

  useEffect(() => {
    pollerRef.current?.stop();
    pollerRef.current = null;
    if (!authorised || !created) return;

    const realtime = connectRealtime({
      socketUrl: () => (presenterToken ? `/socket?token=${encodeURIComponent(presenterToken)}` : null),
      fetchState: () => client.presenterState(created.sessionId),
      onState: setState,
      onStatus: setConnection,
      onEvent: () => setRevision((previous) => previous + 1),
    });
    pollerRef.current = realtime;
    return () => realtime.stop();
  }, [authorised, client, created, presenterToken]);

  const refresh = useCallback(() => {
    void pollerRef.current?.refresh();
  }, []);

  // The phase decides the view; the chart is the one screen the presenter chooses.
  useEffect(() => {
    if (!state) return;
    setView((current) => (current === 'chart' ? 'chart' : state.phase === 'lobby' ? 'lobby' : 'live'));
  }, [state]);

  const act = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        refresh();
      } catch (caught) {
        setError(caught instanceof ApiError ? caught.message : AUTH.unreachable);
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  /**
   * Create, then hand the link over. The presenter key exists in exactly one place after
   * this call returns, so the URL goes into the address bar immediately — a reload on
   * the handover screen must not be the thing that loses it — and the lobby still waits
   * for the confirmation below.
   */
  const create = useCallback(
    (input: CreateSessionInput) => {
      setCreating(true);
      setCreateError(null);
      client
        .createSession(input)
        .then((session) => {
          const next: ConsoleCredentials = {
            sessionId: session.sessionId,
            presenterKey: session.presenterKey,
          };
          const url = consoleUrl(globalThis.location?.origin ?? '', next);
          globalThis.history?.replaceState(null, '', `/console?s=${next.sessionId}&k=${next.presenterKey}`);
          setHandover({ url, joinCode: session.joinCode });
          setCredentials(next);
        })
        .catch((caught: unknown) => {
          setCreateError(caught instanceof ApiError ? caught.message : AUTH.unreachable);
        })
        .finally(() => setCreating(false));
    },
    [client],
  );

  // No session in the URL and none made yet: this is someone starting one, not a broken
  // link. The refusal below is kept for a link that lost half of itself.
  if (!created && entry.kind === 'setup') {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Header connection="live" />
        <Setup busy={creating} error={createError} onCreate={create} />
      </div>
    );
  }

  // Between creation and the lobby. Nothing advances this but the press.
  if (handover) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Header connection="live" />
        <Handover
          consoleUrl={handover.url}
          joinCode={handover.joinCode}
          onContinue={() => setHandover(null)}
        />
      </div>
    );
  }

  if (authorised === false) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Header connection={connection} />
        <Refusal>{refusal}</Refusal>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header connection={connection} />

      {!state && (
        <Refusal>{AUTH.connecting}</Refusal>
      )}

      {state && view === 'lobby' && (
        <Lobby
          state={state}
          round1Seconds={durations.round1Seconds}
          round2Seconds={durations.round2Seconds}
          busy={busy}
          error={error}
          onDurationsChange={(input) =>
            void act(async () => {
              const summary = await client.updateDurations(created!.sessionId, input);
              setDurations({ round1Seconds: summary.round1Seconds, round2Seconds: summary.round2Seconds });
            })
          }
          onStart={() => void act(() => client.start(created!.sessionId))}
        />
      )}

      {state && view === 'live' && (
        <Live
          state={state}
          busy={busy}
          error={error}
          onRelease={() => void act(() => client.release(created!.sessionId))}
          onNextRound={() => void act(() => client.nextRound(created!.sessionId))}
        />
      )}

      {state && view === 'chart' && created && (
        <Chart
          api={client}
          sessionId={created.sessionId}
          round={state.round}
          comparisonAvailable={state.round === 2 && state.phase === 'released'}
          revision={revision}
        />
      )}

      {state && state.phase === 'released' && (
        // The chart is a wide spread, so its control centres under it rather than
        // hanging off a 860px column's left edge halfway across the wall.
        <div
          style={{
            maxWidth: view === 'chart' ? SPREAD_MAX : '860px',
            margin: '0 auto var(--space-6)',
            padding: '0 var(--space-4)',
            ...(view === 'chart' ? { display: 'flex', justifyContent: 'center' } : {}),
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={() => setView(view === 'chart' ? 'live' : 'chart')}>
            {view === 'chart' ? CHART.back : CHART.open}
          </button>
        </div>
      )}
    </div>
  );
};
