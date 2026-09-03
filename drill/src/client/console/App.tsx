import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, ConsoleApi, type PresenterState } from './lib/api';
import { credentialsFromUrl } from './lib/entry';
import { connectRealtime, type Realtime, type RealtimeStatus } from '../shared/realtime';
import { Header, Refusal } from './screens/Chrome';
import { Lobby } from './screens/Lobby';
import { Live } from './screens/Live';
import { Chart } from './screens/Chart';
import { AUTH, CHART } from './copy';

/**
 * The presenter console.
 *
 * Like the participant app, the server decides what is on screen: the phase drives the
 * view. The console holds exactly four authoritative actions (§9) — start round 1,
 * release, start round 2, release — and each appears only in the phase that allows it.
 *
 * It never calls a trio endpoint. G7 would refuse a presenter token on one anyway; the
 * point of not writing the call is that a projected bundle should not contain the code
 * that asks.
 */
type ConsoleView = 'lobby' | 'live' | 'chart';

export const App = ({ api, search }: { api?: ConsoleApi; search?: string } = {}) => {
  const client = useMemo(() => api ?? new ConsoleApi(), [api]);
  const credentials = useMemo(
    () => credentialsFromUrl(search ?? globalThis.location?.search ?? ''),
    [search],
  );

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

  // The URL carries the key; the server turns it into a token (§10.1).
  useEffect(() => {
    if (!credentials) {
      setAuthorised(false);
      setRefusal(AUTH.urlIncomplete);
      return;
    }

    let cancelled = false;
    client
      .presenterToken(credentials.sessionId, credentials.presenterKey)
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
  }, [client, credentials]);

  useEffect(() => {
    pollerRef.current?.stop();
    pollerRef.current = null;
    if (!authorised || !credentials) return;

    const realtime = connectRealtime({
      socketUrl: () => (presenterToken ? `/socket?token=${encodeURIComponent(presenterToken)}` : null),
      fetchState: () => client.presenterState(credentials.sessionId),
      onState: setState,
      onStatus: setConnection,
      onEvent: () => setRevision((previous) => previous + 1),
    });
    pollerRef.current = realtime;
    return () => realtime.stop();
  }, [authorised, client, credentials, presenterToken]);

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
              const summary = await client.updateDurations(credentials!.sessionId, input);
              setDurations({ round1Seconds: summary.round1Seconds, round2Seconds: summary.round2Seconds });
            })
          }
          onStart={() => void act(() => client.start(credentials!.sessionId))}
        />
      )}

      {state && view === 'live' && (
        <Live
          state={state}
          busy={busy}
          error={error}
          onRelease={() => void act(() => client.release(credentials!.sessionId))}
          onNextRound={() => void act(() => client.nextRound(credentials!.sessionId))}
        />
      )}

      {state && view === 'chart' && credentials && (
        <Chart
          api={client}
          sessionId={credentials.sessionId}
          round={state.round}
          comparisonAvailable={state.round === 2 && state.phase === 'released'}
          revision={revision}
        />
      )}

      {state && state.phase === 'released' && (
        <div style={{ maxWidth: '860px', margin: '0 auto var(--space-6)', padding: '0 var(--space-4)' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setView(view === 'chart' ? 'live' : 'chart')}>
            {view === 'chart' ? CHART.back : CHART.open}
          </button>
        </div>
      )}
    </div>
  );
};
