/**
 * TEMPORARY. Phase 5 replaces this whole module with a WebSocket.
 *
 * §10.4 specifies a socket per device, carrying phase_changed, submission_count_changed
 * and reports_released. Phase 5 has not happened yet, so the device asks instead: GET
 * /trios/:id/state every two seconds, re-running the phase guard on each result.
 *
 * This is deliberately the only place that polls, and the only place that knows how
 * often. When the socket lands, delete this file and call the same onState callback from
 * the socket's message handler — nothing else in the app needs to change.
 */
import type { Api, TrioState } from './api';

export const POLL_INTERVAL_MS = 2000;

export interface PollOptions {
  intervalMs?: number;
  onState: (state: TrioState) => void;
  onError?: (error: unknown) => void;
}

export interface Poller {
  stop(): void;
  /** Fetch once, now, without waiting for the next tick. */
  refresh(): Promise<void>;
}

export const startPolling = (api: Api, trioId: string, options: PollOptions): Poller => {
  const intervalMs = options.intervalMs ?? POLL_INTERVAL_MS;
  let stopped = false;
  let inFlight = false;

  const tick = async (): Promise<void> => {
    // A slow response must not stack requests behind it on bad venue wifi.
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const state = await api.trioState(trioId);
      if (!stopped) options.onState(state);
    } catch (caught) {
      // A dropped poll is not an error worth interrupting the round for: the next tick
      // will pick the state up again.
      if (!stopped) options.onError?.(caught);
    } finally {
      inFlight = false;
    }
  };

  const handle = setInterval(() => void tick(), intervalMs);
  void tick();

  return {
    stop: () => {
      stopped = true;
      clearInterval(handle);
    },
    refresh: tick,
  };
};
