import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, ConsoleApi, type PresenterState } from './lib/api';
import { credentialsFromUrl } from './lib/entry';
import { startPolling, type Poller } from '../shared/polling';
import { Header, Refusal } from './screens/Chrome';
import { Lobby } from './screens/Lobby';
import { Live } from './screens/Live';
import { Chart } from './screens/Chart';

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
  const [refusal, setRefusal] = useState<string | null>(null);
  const [state, setState] = useState<PresenterState | null>(null);
  const [durations, setDurations] = useState<{ round1Seconds: number | null; round2Seconds: number | null }>({
    round1Seconds: null,
    round2Seconds: null,
  });
  const [view, setView] = useState<ConsoleView>('lobby');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollerRef = useRef<Poller | null>(null);

  // The URL carries the key; the server turns it into a token (§10.1).
  useEffect(() => {
    if (!credentials) {
      setAuthorised(false);
      setRefusal(
        'This console URL is incomplete. It should look like /console?s=<sessionId>&k=<presenterKey> — the link saved when the session was created.',
      );
      return;
    }

    let cancelled = false;
    client
      .presenterToken(credentials.sessionId, credentials.presenterKey)
      .then(({ presenterToken }) => {
        if (cancelled) return;
        client.setToken(presenterToken);
        setAuthorised(true);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setAuthorised(false);
        setRefusal(
          caught instanceof ApiError
            ? caught.status === 403
              ? 'That presenter key is not right for this session. Check the link saved when the session was created — the key is shown once and cannot be recovered.'
              : caught.message
            : 'Could not reach the server.',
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

    const poller = startPolling(() => client.presenterState(credentials.sessionId), { onState: setState });
    pollerRef.current = poller;
    return () => poller.stop();
  }, [authorised, client, credentials]);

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
        setError(caught instanceof ApiError ? caught.message : 'Could not reach the server.');
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  if (authorised === false) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Header />
        <Refusal>{refusal}</Refusal>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />

      {!state && (
        <Refusal>Connecting to the session…</Refusal>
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

      {state && view === 'chart' && <Chart />}

      {state && state.phase === 'released' && (
        <div style={{ maxWidth: '860px', margin: '0 auto var(--space-6)', padding: '0 var(--space-4)' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setView(view === 'chart' ? 'live' : 'chart')}>
            {view === 'chart' ? 'Back to the round' : 'What the room caught'}
          </button>
        </div>
      )}
    </div>
  );
};
