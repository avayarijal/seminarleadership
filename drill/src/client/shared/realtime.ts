/**
 * The realtime connection both clients use (§10.5, D4).
 *
 * This replaces shared/polling.ts, which was built as a single deletion point and has
 * been deleted. The contract it exposed is unchanged: something calls `onState` with
 * fresh server state, and the phase guard decides what to render. Nothing downstream
 * knows whether that state arrived because of a socket message or a fetch.
 *
 * Three things this has to survive, in a room we do not control:
 *
 * 1. A phone that slept. On every reconnect the device RE-FETCHES state rather than
 *    assuming it missed nothing — a device that slept through phase_changed must land on
 *    the right screen, not the one it went to sleep on.
 * 2. A socket that will not open at all. Blocked WebSockets on venue wifi are common
 *    enough to plan for, so while the connection is not live the device falls back to
 *    fetching state on an interval. The drill runs either way; it is just less immediate.
 * 3. A connection that drops repeatedly. Backoff is exponential and capped, so a device
 *    that cannot connect does not hammer the Worker for the length of the seminar.
 */

export type RealtimeStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

/** The seven events of §10.5, as they arrive. */
export interface RealtimeEvent {
  type: string;
  [key: string]: unknown;
}

export interface RealtimeOptions<T> {
  /** Null when this device has no token yet; the connection idles until it does. */
  socketUrl: () => string | null;
  /** Fetches authoritative state. Called on connect, on every event, and on reconnect. */
  fetchState: () => Promise<T>;
  onState: (state: T) => void;
  onEvent?: (event: RealtimeEvent) => void;
  onStatus?: (status: RealtimeStatus) => void;
  /** How often to fetch while the socket is not live. */
  fallbackIntervalMs?: number;
  /** Injected in tests. */
  socketFactory?: (url: string) => RealtimeSocket;
}

/** The slice of WebSocket this module uses, so a test can supply its own. */
export interface RealtimeSocket {
  addEventListener(type: 'open' | 'message' | 'close' | 'error', listener: (event: unknown) => void): void;
  close(): void;
}

export interface Realtime {
  stop(): void;
  /** Fetch once, now. */
  refresh(): Promise<void>;
}

export const FALLBACK_INTERVAL_MS = 2000;
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];

export const backoffFor = (attempt: number): number =>
  BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] as number;

export const connectRealtime = <T>(options: RealtimeOptions<T>): Realtime => {
  const fallbackIntervalMs = options.fallbackIntervalMs ?? FALLBACK_INTERVAL_MS;
  const makeSocket =
    options.socketFactory ?? ((url: string) => new WebSocket(url) as unknown as RealtimeSocket);

  let stopped = false;
  let socket: RealtimeSocket | null = null;
  let attempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let fallbackTimer: ReturnType<typeof setInterval> | null = null;
  let fetching = false;

  const setStatus = (status: RealtimeStatus): void => options.onStatus?.(status);

  const refresh = async (): Promise<void> => {
    // A slow response must not stack requests behind it on bad venue wifi.
    if (stopped || fetching) return;
    fetching = true;
    try {
      const state = await options.fetchState();
      if (!stopped) options.onState(state);
    } catch {
      // A dropped fetch is not worth interrupting a round for; the next one will do.
    } finally {
      fetching = false;
    }
  };

  const startFallback = (): void => {
    if (stopped || fallbackTimer !== null) return;
    fallbackTimer = setInterval(() => void refresh(), fallbackIntervalMs);
  };

  const stopFallback = (): void => {
    if (fallbackTimer !== null) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const scheduleReconnect = (): void => {
    if (stopped || reconnectTimer !== null) return;
    const delay = backoffFor(attempt);
    attempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      open();
    }, delay);
  };

  const open = (): void => {
    if (stopped || socket !== null) return;

    const url = options.socketUrl();
    if (url === null) {
      // No token yet. Try again shortly; nothing to fetch either.
      scheduleReconnect();
      return;
    }

    setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
    // Until the socket is live, the device keeps asking. This is what makes a blocked
    // WebSocket a slower drill rather than a broken one.
    startFallback();

    let live: RealtimeSocket;
    try {
      live = makeSocket(url);
    } catch {
      setStatus('offline');
      scheduleReconnect();
      return;
    }
    socket = live;

    live.addEventListener('open', () => {
      if (stopped) return;
      attempt = 0;
      setStatus('live');
      stopFallback();
      // The reconnect re-fetch: never assume nothing was missed.
      void refresh();
    });

    live.addEventListener('message', (event) => {
      if (stopped) return;
      const data = (event as { data?: unknown }).data;
      if (typeof data !== 'string' || data === 'pong') return;
      try {
        const parsed = JSON.parse(data) as RealtimeEvent;
        options.onEvent?.(parsed);
      } catch {
        // A message we cannot read still means something changed.
      }
      // Every event re-reads state rather than patching it locally: the guard has one
      // input, and the server stays the only authority on what the screen shows.
      void refresh();
    });

    const dropped = (): void => {
      if (stopped || socket !== live) return;
      socket = null;
      setStatus('offline');
      startFallback();
      scheduleReconnect();
    };

    live.addEventListener('close', dropped);
    live.addEventListener('error', dropped);
  };

  void refresh();
  open();

  return {
    stop: () => {
      stopped = true;
      stopFallback();
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      try {
        socket?.close();
      } catch {
        // Already gone.
      }
      socket = null;
    },
    refresh,
  };
};
